import { phoneTests } from './phone'
import { test, expect, type Page } from '@playwright/test'
import { record } from '../../../src/core/replay'
import { createSim,type Input,type State } from '../sim'
import { play,lose,plan } from '../bot'
import { levels } from '../levels'

const path='/games/heist/'
const output='artifacts/heist/'
const errors=new WeakMap<Page,string[]>()
test.beforeEach(({page})=>{
  const log:string[]=[]
  errors.set(page,log)
  page.on('console',msg=>{if(msg.type()==='error') log.push(msg.text())})
  page.on('pageerror',err=>log.push(err.message))
})
test.afterEach(({page})=>expect(errors.get(page)).toEqual([]))
async function ready(page:Page) {
  await page.waitForFunction(()=>window.__lab?.ready)
  await expect(page.getByRole('alert')).toHaveCount(0)
}

for(const [width,height] of [[1280,800],[390,844]] as const) {
  test('live keyboard and pointer '+width,async({page})=>{
    await page.setViewportSize({width,height})
    await page.goto(path)
    await ready(page)
    const state=()=>page.evaluate(()=>window.__lab!.state() as State)
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowUp')
    await page.waitForFunction(()=>(window.__lab!.state() as State).player.y===11)
    await page.getByRole('button',{name:/Sneak/}).click()
    await page.locator('.pad').click({position:{x:77,y:75}})
    await page.waitForFunction(()=>(window.__lab!.state() as State).player.x===5)
    expect((await state()).player.duration).toBe(24)
    await page.keyboard.press('Space')
    await expect.poll(async()=> (await state()).stone).toEqual({x:5,y:11})
    await expect(page.locator('canvas')).toBeInViewport({ratio:1})
    await page.screenshot({path:output+width+'-live.png'})
    await page.getByRole('button',{name:/Retry/}).click()
    expect((await state()).player.x).toBe(4)
    await page.keyboard.down('ArrowUp')
    await page.waitForFunction(() => window.__lab!.events.includes('letter'))
    await page.keyboard.up('ArrowUp')
    expect((await state()).letters[0]?.held).toBe(true)
  })
}

test('replay matches Node, pixels repeat and outcome changes',async({page})=>{
  const step=(inputs:Input[])=>page.evaluate(batch=>{
    window.__lab!.step(batch)
    return [window.__lab!.phase,window.__lab!.hash()]
  },inputs)
  const tape=record(createSim(),play())
  const canvas=page.locator('canvas')
  const shot=(name:string)=>page.screenshot({path:output+name+'.png'})
  await page.goto(path+'?test=1')
  await ready(page)
  await shot('title')
  const title=await canvas.screenshot()
  await step(tape.inputs.slice(0,425))
  const mid=await canvas.screenshot()
  expect(mid.equals(title)).toBe(false)
  await shot('mid')
  await page.reload()
  await ready(page)
  await step(tape.inputs.slice(0,425))
  expect((await canvas.screenshot()).equals(mid)).toBe(true)
  expect(await step(tape.inputs.slice(425))).toEqual(['won',tape.hash])
  await shot('win')
  await page.reload()
  await ready(page)
  expect(await step(lose())).toEqual(['lost',record(createSim(),lose()).hash])
  await shot('lost')
  await page.getByRole('button',{name:/Try again/}).click()
  expect(await page.evaluate(()=>window.__lab!.phase)).toBe('playing')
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

test('a tap made during a step is kept',async({page})=>{
  await page.goto(path)
  await ready(page)
  await page.keyboard.press('Enter')
  const [first,second]=plan(42)[0]!.moves.map(({dir})=>'Arrow'+dir[0]!.toUpperCase()+dir.slice(1))
  const [from,left]=await page.evaluate(async keys=>{
    const player=()=>(window.__lab!.state() as State).player
    const tap=(key:string)=>{ for(const type of ['keydown','keyup']) dispatchEvent(new KeyboardEvent(type,{key,code:key})) }
    const until=async(done:()=>boolean)=>{ while(!done()) await new Promise(requestAnimationFrame) }
    const from=player().to
    tap(keys[0]!)
    await until(()=>player().left>0 && player().left<9)
    const left=player().left
    tap(keys[1]!)
    return [from,left] as const
  },[first!,second!])
  expect(left).toBeGreaterThan(0)
  await expect.poll(()=>page.evaluate(({x,y})=>{
    const {to}=(window.__lab!.state() as State).player
    return Math.abs(to.x-x)+Math.abs(to.y-y)
  },from)).toBe(2)
})

test('live delayed key taps deliver nine letters',async({page})=>{
  await page.goto(path)
  await ready(page)
  const districts=plan(42)
  const live=()=>page.evaluate(()=>window.__lab!.state() as State)
  const at=(p:{x:number,y:number})=>p.x+19*p.y
  // A stalled machine can hold a key past one step and walk the player off the
  // route. Only that earns a retry: being caught on the route fails the test.
  let strays=0
  for(let i=0;i<districts.length;) {
    const {wait,moves}=districts[i]!
    let cell=at(levels[i]!.spawn), from=cell, previous=-1
    if(await page.evaluate(()=>window.__lab!.phase!=='playing')) await page.keyboard.press('Enter')
    for(const {dir,delay} of moves) {
      const ready=await page.waitForFunction(({previous,delay,wait})=>{
        const s=window.__lab!.state() as State
        const position=s.player.to.x+19*s.player.to.y
        if(s.phase!=='playing') return {due:0,position}
        if(previous===position) return false
        const due=previous===-1?wait:s.tick+s.player.left
        return {due:due+delay,position}
      },{previous,delay,wait})
      const turn=await ready.jsonValue()
      if(!turn || !turn.due || turn.position!==cell) break
      await page.waitForFunction(t=>window.__lab!.phase!=='playing' || (window.__lab!.state() as State).tick>=t,turn.due)
      if(await page.evaluate(()=>window.__lab!.phase!=='playing')) break
      previous=from=cell
      cell+={up:-19,down:19,left:-1,right:1}[dir]
      await page.keyboard.press('Arrow'+dir[0]!.toUpperCase()+dir.slice(1))
    }
    const place=at((await live()).player.to)
    if(place!==cell && place!==from) {
      expect(++strays,'key held past a step').toBeLessThan(4)
      await page.keyboard.press('r')
      continue
    }
    await page.waitForFunction(()=>window.__lab!.phase!=='playing',null,{timeout:3000})
    const s=await live()
    console.log('heist live',i+1,s.tick,s.phase,'strays',strays)
    expect(s.phase).toBe(i===2?'won':'clear')
    expect(s.letters.every(l=>l.held)).toBe(true)
    i++
  }
})

phoneTests('heist',async page=>{
  await page.getByRole('button',{name:/Sneak/}).tap()
  await page.locator('.pad').tap({position:{x:74,y:22}})
  await page.waitForFunction(()=>(window.__lab!.state() as State).player.y===11)
  expect(await page.evaluate(()=>(window.__lab!.state() as State).player.duration)).toBe(24)
  await page.getByRole('button',{name:/Pebble/}).tap()
  await expect.poll(()=>page.evaluate(()=>(window.__lab!.state() as State).cooldown)).toBeGreaterThan(0)
})
