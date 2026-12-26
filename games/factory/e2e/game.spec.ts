import { phone } from '../../../src/ui/phone'
import { test, expect, type Page } from '@playwright/test'
import { record } from '../../../src/core/replay'
import { play, routes } from '../bot'
import { createSim, type Input } from '../sim'
import { project, height, width } from '../geometry'
import { levels, tools } from '../levels'

const path = '/games/factory/'
const output = 'artifacts/factory/'
const errors = new WeakMap<Page, string[]>()
test.beforeEach(({page})=>{
  const log: string[] = []
  errors.set(page,log)
  page.on('console',msg=>{if (msg.type()==='error') log.push(msg.text())})
  page.on('pageerror',error=>log.push(error.message))
})
test.afterEach(({page})=>expect(errors.get(page)).toEqual([]))
async function ready(page: Page) {
  await page.waitForFunction(()=>window.__lab?.ready)
  await expect(page.getByRole('alert')).toHaveCount(0)
}

for (const phone of [false,true]) test.describe(phone?'touch':'mouse',()=>{
  test.use(phone?{viewport:{width:390,height:844},hasTouch:true}:{})
  test('build and ship with the live clock',async({page})=>{
    await page.goto(path)
    await ready(page)
    const button = (name:string) => page.getByRole('button',{name,exact:true})
    const click = async(name:string)=>phone?button(name).tap():button(name).click()
    const canvas = page.locator('canvas')
    const phase = ()=>page.evaluate(()=>window.__lab!.phase)
    if (phone) await click('Open workshop　→')
    else await page.keyboard.press('Enter')
    await expect(button('Start tide')).toBeInViewport({ratio:1})
    await expect(canvas).toBeInViewport({ratio:1})
    await click('1×')
    for (const [index,route] of routes.entries()) {
      if (index) await click('Next island　→')
      const tile = async(at:number)=>{
        const r = (await canvas.boundingBox())!
        const p = project(at,levels[index]!.heights[at]!)
        const position = {x:p.x*r.width/width,y:p.y*r.height/height}
        if (phone) await canvas.tap({position})
        else await canvas.click({position})
      }
      for (const [at,tool,turn] of route) {
        await clickByText(tools[tool])
        await tile(at)
        if (turn) {await clickByText('Rotate'); await tile(at)}
      }
      async function clickByText(name:string) {
        const b = page.locator('.tools button').filter({hasText:name})
        if (phone) await b.tap()
        else await b.click()
      }
      if (!index) {
        if (phone) await click('Undo')
        else await page.keyboard.press('z')
        await expect(button('Redo')).toBeEnabled()
        if (phone) await click('Redo')
        else await page.keyboard.press('y')
        await click('Save')
        await clickByText('Remove')
        await tile(12)
        await click('Load')
        if (phone) await click('Start tide')
        else await page.keyboard.press('Space')
        await click('Pause')
        await expect.poll(phase).toBe('paused')
        await click('Resume')
      } else await click('Start tide')
      await expect.poll(phase,{timeout:20000}).toBe(index===3?'won':'clear')
    }
    await page.screenshot({path:output+(phone?'touch':'mouse')+'.png'})
  })
})

test('replay agrees with Node, repeatable pixels and tide loss',async({page})=>{
  const step = (batch:Input[])=>page.evaluate(b=>window.__lab!.step(b),batch)
  const shot = (name:string)=>page.screenshot({path:output+name+'.png'})
  const tape = record(createSim(),play())
  await page.goto(path+'?test=1')
  await ready(page)
  await shot('title')
  const canvas = page.locator('canvas'), initial = await canvas.screenshot()
  await step(tape.inputs.slice(0,330))
  const mid = await canvas.screenshot()
  expect(initial.equals(mid)).toBe(false)
  await shot('mid')
  await page.reload()
  await ready(page)
  await step(tape.inputs.slice(0,330))
  expect((await canvas.screenshot()).equals(mid)).toBe(true)
  await step(tape.inputs.slice(330))
  expect(await page.evaluate(()=>window.__lab!.phase)).toBe('won')
  expect(await page.evaluate(()=>window.__lab!.hash())).toBe(tape.hash)
  expect(await page.evaluate(()=>window.__lab!.events)).toEqual(tape.events)
  await shot('won')
  await step(play(false))
  expect(await page.evaluate(()=>window.__lab!.phase)).toBe('lost')
  await shot('lost')
})
test('ten mount cycles cancel pending frames and voices', async ({ page }) => {
  await page.addInitScript(() => {
    const frames = new Set<number>()
    const request = window.requestAnimationFrame.bind(window)
    const cancel = window.cancelAnimationFrame.bind(window)
    window.requestAnimationFrame = fn => {
      const id = request(time => { frames.delete(id); fn(time) })
      frames.add(id)
      return id
    }
    window.cancelAnimationFrame = id => { frames.delete(id); cancel(id) }
    const voices = new Set<AudioBufferSourceNode>()
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer && this.buffer.length > 1) voices.add(this)
      this.addEventListener('ended', () => voices.delete(this), { once: true })
      return start.apply(this, args)
    }
    const stop = AudioBufferSourceNode.prototype.stop
    AudioBufferSourceNode.prototype.stop = function (when) {
      if (!when) voices.delete(this)
      return stop.call(this, when)
    }
    Object.assign(window, { pending: () => [frames.size, voices.size] })
  })
  await page.goto(path)
  for (let i = 0; i < 10; i++) {
    await ready(page)
    await expect(page.locator('canvas')).toHaveCount(1)
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowRight')
    // Building, or refusing to build, makes a sound on every press.
    await expect.poll(async () => {
      await page.keyboard.press('Enter')
      return page.evaluate(() => Reflect.get(window, 'pending')()[1])
    }, { intervals: [20, 50] }).toBeGreaterThan(0)
    const [playing, remaining] = await page.evaluate(() => {
      const voices = () => Reflect.get(window, 'pending')()[1]
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
      const before = voices()
      window.dispatchEvent(new PageTransitionEvent('pagehide'))
      return [before, voices()]
    })
    expect(playing).toBeGreaterThan(0)
    expect(remaining).toBe(0)
    await expect(page.locator('canvas')).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => Reflect.get(window, 'pending')())).toEqual([0, 0])
    if (i < 9) await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')))
  }
})

test.describe('phone layout', () => {
  test.use({ hasTouch: true })
  test('targets and landscape play', async ({ page }) => {
    await phone(page, 'factory', /Open workshop/i)
    await page.getByRole('button',{name:'Start tide'}).tap()
    expect(await page.evaluate(()=>window.__lab!.phase)).toBe('running')
  })
})

test('keyboard alone completes the live campaign',async({page})=>{
  await page.goto(path)
  await ready(page)
  const press = (key:string)=>page.keyboard.press(key)
  for (const [index,route] of routes.entries()) {
    await press('Enter')
    if (!index) await press('f')
    let cursor=-1
    for (const [at,tool,turn] of route) {
      while (cursor<at) if (levels[index]!.heights[++cursor]!>=0) await press('ArrowRight')
      await press(String(tool+1))
      await press('Enter')
      if (turn) { await press('6'); await press('Enter') }
    }
    await press('Space')
    await expect.poll(()=>page.evaluate(()=>window.__lab!.phase),{timeout:20000}).toBe(index===3?'won':'clear')
  }
})
