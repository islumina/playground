import { phone } from '../../../src/ui/phone'
import { test, expect, type Page } from '@playwright/test'
import { record } from '../../../src/core/replay'
import { edges, expand } from '../bot'
import { width } from '../levels'
import { createSim, type Input, type State } from '../sim'
import { solutions } from '../solutions'

const path = '/games/platformer/'
const errors = new WeakMap<Page,string[]>()
test.beforeEach(({page}) => {
  const log: string[] = []
  errors.set(page,log)
  page.on('console', msg => { if (msg.type() === 'error') log.push(msg.text()) })
  page.on('pageerror', error => log.push(error.message))
})
test.afterEach(({page}) => expect(errors.get(page)).toEqual([]))

async function ready(page: Page) {
  await page.waitForFunction(() => window.__lab?.ready)
  await expect(page.getByRole('alert')).toHaveCount(0)
}
const state = (page: Page) => page.evaluate(() => window.__lab!.state() as State)
const shot = (page: Page,name: string) => page.screenshot({ path: 'artifacts/platformer/'+name+'.png' })

test('held right crosses a screen, pauses and resumes', async ({page}) => {
  await page.goto(path)
  await ready(page)
  await page.keyboard.press('Enter')
  await page.keyboard.down('ArrowRight')
  await page.waitForFunction(w => (window.__lab!.state() as State).x > w, width)
  await page.keyboard.up('ArrowRight')
  await page.keyboard.press('p')
  const frozen = await state(page)
  expect(frozen.phase).toBe('paused')
  await page.keyboard.press('Space')
  expect(await state(page)).toEqual(frozen)
  await page.keyboard.press('p')
  expect((await state(page)).phase).toBe('playing')
})

test('real time solution with physical key edges', async ({page},info) => {
  await page.goto(path)
  await ready(page)
  for (const level of solutions.keys()) {
    await page.keyboard.press('Enter')
    await page.keyboard.down('ArrowRight')
    const drift = []
    for (const [i,x] of edges(level).entries()) {
      await page.waitForFunction(target => {
        const s = window.__lab!.state() as State
        return s.x >= target || s.phase !== 'playing'
      }, x, {timeout:5000})
      if (i % 2) await page.keyboard.up('Space')
      else await page.keyboard.down('Space')
      const actual = await state(page)
      drift.push(actual.x - x)
      if (actual.phase !== 'playing') break
    }
    await page.waitForFunction(() => window.__lab!.phase !== 'playing',null,{ timeout:5000 })
    await page.keyboard.up('Space')
    await page.keyboard.up('ArrowRight')
    const end = await state(page)
    await info.attach('live-route-'+level+'.json',{ body: JSON.stringify({drift,end}), contentType:'application/json' })
    console.log(level+1, end.phase, end.x, drift)
    expect(end).toMatchObject({ level, phase: level === 3 ? 'finished' : 'cleared' })
  }
})

test('manual pixels, death, four route midpoints and final replay', async ({page}) => {
  const step = (batch: Input[]) => page.evaluate(inputs => window.__lab!.step(inputs),batch)
  await page.goto(path+'?test=1')
  await ready(page)
  const canvas = page.locator('canvas')
  await shot(page,'title')
  const title = await canvas.screenshot()
  const firstRoute = expand(solutions[0]!)
  const half = firstRoute.slice(0,Math.floor(firstRoute.length/2))
  await step(half)
  const first = await canvas.screenshot()
  expect(first.equals(title)).toBe(false)
  await step(Array<Input>(200).fill('right'))
  expect((await state(page)).phase).toBe('dead')
  await shot(page,'death')
  await page.reload()
  await ready(page)
  const sim = createSim()
  for (const [i,path] of solutions.entries()) {
    const inputs = expand(path), mid = Math.floor(inputs.length/2)
    for (const [j,batch] of [inputs.slice(0,mid),inputs.slice(mid)].entries()) {
      await step(batch)
      const expected = record(sim,batch)
      expect(await page.evaluate(() => window.__lab!.hash())).toBe(expected.hash)
      if (!j) {
        if (!i) expect((await canvas.screenshot()).equals(first)).toBe(true)
        await shot(page,'level-'+(i+1))
      }
    }
  }
  expect((await state(page)).phase).toBe('finished')
  expect(await page.evaluate(() => window.__lab!.events)).toEqual(record(createSim(),solutions.flatMap(expand)).events)
  await shot(page,'finish')
})

test.describe('phone', () => {
  test.use({viewport:{width:390,height:844},hasTouch:true})
  test('touch movement and jump together', async ({page}) => {
    await page.goto(path)
    await ready(page)
    await page.getByRole('button',{name:/Start/}).tap()
    await expect(page.locator('canvas')).toBeInViewport({ratio:1})
    const points = await Promise.all(['right','jump'].map(async (name,id) => {
      const button = page.getByRole('button',{name:new RegExp('^'+name,'i')})
      await expect(button).toBeInViewport({ratio:1})
      const box = (await button.boundingBox())!
      return { id,x:box.x+box.width/2,y:box.y+box.height/2 }
    }))
    const client = await page.context().newCDPSession(page)
    await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points})
    await page.waitForFunction(() => {
      const s = window.__lab!.state() as State
      return s.vx > 0 && s.vy < 0
    })
    await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await shot(page,'phone')
  })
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
    await page.keyboard.press('Space')
    await expect.poll(() => page.evaluate(() => Reflect.get(window, 'pending')()[1]),
      { intervals: [20, 50] }).toBeGreaterThan(0)
    const remaining = await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pagehide'))
      return Reflect.get(window, 'pending')()[1]
    })
    expect(remaining).toBe(0)
    await expect(page.locator('canvas')).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => Reflect.get(window, 'pending')())).toEqual([0, 0])
    if (i < 9) await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')))
  }
})

test.describe('phone layout', () => {
  test.use({ hasTouch: true })
  test('targets and landscape play', async ({ page }) => {
    await phone(page, 'platformer', /Start/i)
    for (const name of ['jump', 'Pause', 'Resume']) {
      await page.getByRole('button', { name: new RegExp('^' + name, 'i') }).first().tap()
    }
    expect(await page.evaluate(() => window.__lab!.phase)).toBe('playing')
  })
})
