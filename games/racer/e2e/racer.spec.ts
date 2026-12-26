import { phoneTests } from '../../heist/e2e/phone'
import { expect, test, type Page } from '@playwright/test'
import { record } from '../../../src/core/replay'
import { drive, pilot } from '../bot'
import { createSim, gas, left, right, type Input, type State } from '../sim'

const path = '/games/racer/'
const output = 'artifacts/racer/'
const errors = new WeakMap<Page,string[]>()
test.beforeEach(({page}) => {
  const log: string[] = []
  errors.set(page,log)
  page.on('pageerror',e=>log.push(e.message))
  page.on('console',m=>{if (m.type()==='error') log.push(m.text())})
})
test.afterEach(({page})=>expect(errors.get(page)).toEqual([]))

async function ready(page: Page) {
  await page.waitForFunction(()=>window.__lab?.ready)
  await expect(page.getByRole('alert')).toHaveCount(0)
}

test('repeatable pixels, loss, retry, campaign and ghost', async ({page})=>{
  const step = (inputs: Input[])=>page.evaluate(batch=>window.__lab!.step(batch),inputs)
  const shot = (name:string)=>page.screenshot({path:output+name+'.png'})
  await page.goto(path+'?test=1')
  await ready(page)
  await shot('title')
  const tape = drive()
  const canvas = page.locator('canvas')
  const title = await canvas.screenshot()
  await step(tape.slice(0,450))
  const mid = await canvas.screenshot()
  expect(mid.equals(title)).toBe(false)
  await shot('mid')
  await page.reload()
  await ready(page)
  await step(drive(false))
  await expect(page.getByRole('heading',{name:'Missed cut'})).toBeVisible()
  await shot('lost')
  await page.getByRole('button',{name:'Retry'}).click()
  await step(tape.slice(1,450))
  expect((await canvas.screenshot()).equals(mid)).toBe(true)
  await page.reload()
  await ready(page)
  await step(tape)
  const expected = record(createSim(),tape)
  expect(await page.evaluate(()=>window.__lab!.phase)).toBe('won')
  expect(await page.evaluate(()=>window.__lab!.hash())).toBe(expected.hash)
  expect(await page.evaluate(()=>window.__lab!.events)).toEqual(expected.events)
  await shot('win')
  await step(tape.slice(0,400))
  await expect(page.getByText(/GHOST/)).toBeVisible()
  await step(tape.slice(400))
  expect(await page.evaluate(()=>window.__lab!.hash())).toBe(expected.hash)
})

test('live touch, keyboard, braking and continuous engine pitch', async ({browser})=>{
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true})
  const log:string[]=[]
  page.on('pageerror',e=>log.push(e.message))
  page.on('console',m=>{if (m.type()==='error') log.push(m.text())})
  await page.addInitScript(()=>{
    const start = AudioBufferSourceNode.prototype.start
    const engines:AudioBufferSourceNode[]=[]
    AudioBufferSourceNode.prototype.start = function(...args) {
      if (this.loop) engines.push(this)
      return start.apply(this,args)
    }
    Object.assign(window,{rates:()=>engines.map(e=>e.playbackRate.value)})
  })
  await page.goto(path)
  await ready(page)
  await page.getByRole('button',{name:/Start race/}).tap()
  const rates = ()=>page.evaluate(()=>Reflect.get(window,'rates')())
  await expect.poll(rates).toHaveLength(1)
  const idle = (await rates())[0]
  const gas = page.getByRole('button',{name:'Gas'})
  await expect(gas).toBeInViewport({ratio:1})
  await gas.hover()
  await page.mouse.down()
  const player = ()=>page.evaluate(()=>(window.__lab!.state() as State).cars[0]!)
  await expect.poll(async()=>(await player()).speed,{timeout:20000}).toBeGreaterThan(18)
  expect(await rates()).toHaveLength(1)
  expect((await rates())[0]).toBeGreaterThan(idle)
  await page.keyboard.down('ArrowRight')
  await expect.poll(async()=>(await player()).x).toBeGreaterThan(100)
  await page.keyboard.up('ArrowRight')
  await page.mouse.up()
  await page.keyboard.down('ArrowDown')
  await expect.poll(async()=>(await player()).speed).toBe(0)
  await page.screenshot({path:output+'phone.png'})
  await page.keyboard.up('ArrowDown')
  expect(log).toEqual([])
  await page.close()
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
    await expect.poll(() => page.evaluate(() => {
      return Reflect.get(window, 'pending')()[1]
    }), { intervals: [20, 50] }).toBeGreaterThan(0)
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

test('live delayed steering qualifies on all three tracks',async({page})=>{
  await page.goto(path)
  await ready(page)
  const decide=pilot(42)
  for(let i=0;i<3;i++) {
    await page.keyboard.press('Enter')
    await page.keyboard.down('ArrowUp')
    let held=''
    for(;;) {
      const s=await page.evaluate(()=>new Promise<State>(resolve=>{
        requestAnimationFrame(()=>resolve(window.__lab!.state() as State))
      }))
      if(s.phase!=='racing' && s.phase!=='countdown') {
        console.log('racer live',i+1,s.tick,s.rank,s.phase)
        expect(s.phase).toBe(i===2?'won':'cleared')
        break
      }
      const input=decide(s)
      const key=input&left?'ArrowLeft':input&right?'ArrowRight':''
      if(key!==held) {
        if(held) await page.keyboard.up(held)
        if(key) await page.keyboard.down(key)
        held=key
      }
    }
    if(held) await page.keyboard.up(held)
    await page.keyboard.up('ArrowUp')
  }
})

phoneTests('racer',async page=>{
  const cdp=await page.context().newCDPSession(page)
  const points=await page.locator('nav button').evaluateAll(nodes=>nodes.map((node,id)=>{
    const r=node.getBoundingClientRect()
    return {id,x:r.x+r.width/2,y:r.y+r.height/2}
  }))
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[points[3]!]})
  await page.waitForFunction(()=>(window.__lab!.state() as State).cars[0]!.speed>=12)
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[points[3]!,points[0]!]})
  await page.waitForFunction(mask=>{
    const s=window.__lab!.state() as State
    return s.keys===mask && s.cars[0]!.x < -100
  },gas|left)
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await page.waitForFunction(()=>(window.__lab!.state() as State).keys===0)
  await cdp.detach()
})
