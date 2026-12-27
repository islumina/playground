import { expect, test, type Page } from '@playwright/test'
import { guard, issues, open, sizes, state, step, visits } from '../../e2e/page'
import { replay } from '../../../src/core/replay'
import { createSim, type Input, type State } from '../sim'

guard()
test.use({ deviceScaleFactor:3, hasTouch:true, viewport:{ width:390,height:844 } })
const ticks = (n:number) => Array.from({ length:n }, () => [])
const crash = () => [['up'],...ticks(99)]
const head = async (page:Page) => (await state<State>(page)).body[0]
const start = async (page:Page) => {
  await open(page,'snake','test=1&lang=en&seed=42&tape=1')
  await page.getByText('Start',{ exact:true }).tap()
}

test('phone backing store, four walls and starting head',async ({ page }) => {
  await start(page)
  const image = await page.locator('canvas').evaluate(canvas => {
    if (!(canvas instanceof HTMLCanvasElement)) throw Error('Expected canvas')
    const { width,height } = canvas.getBoundingClientRect()
    const copy = document.createElement('canvas')
    copy.width = canvas.width
    copy.height = canvas.height
    const ctx = copy.getContext('2d',{ willReadFrequently:true })!
    ctx.drawImage(canvas,0,0)
    function rgb(x:number,y:number) {
      return [...ctx.getImageData(x*copy.width/640,y*copy.height/640,1,1).data].slice(0,3)
    }
    return {
      css:[Math.round(width*3),Math.round(height*3)], pixels:[canvas.width,canvas.height],
      walls:[rgb(2,320),rgb(638,320),rgb(320,2),rgb(320,638)], head:rgb(336,336),
    }
  })
  expect(image.pixels).toEqual(image.css)
  expect(image.pixels[0]).toBe(image.pixels[1])
  expect(image.walls).toEqual(Array(4).fill([121,150,101]))
  expect(image.head).toEqual([36,98,74])
  for (const place of ['meadow','city','space']) {
    if (place !== 'meadow') await step(page,[...crash(),[place,'start']])
    const colors = await page.locator('section b').evaluate(el =>
      [getComputedStyle(el).color,getComputedStyle(document.body).backgroundColor])
    expect(colors).toEqual(['rgb(35, 62, 52)','rgb(246, 243, 233)'])
  }
})

test('two presses before the first tick, pause, validation and replay',async ({ page }) => {
  await start(page)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  await step(page,ticks(9))
  expect(await head(page)).toBe(211)
  const before = await state<State>(page)
  await page.keyboard.press('p')
  await page.keyboard.press('ArrowLeft')
  await step(page,ticks(60))
  expect(await state(page)).toEqual(before)
  await page.keyboard.press('Space')
  await expect(page.getByText('Pause',{ exact:true })).toBeVisible()
  await step(page,ticks(9))
  expect(await head(page)).toBe(231)
  await expect(step(page,[[],['bad']])).rejects.toThrow('Invalid input')
  const capture = await page.evaluate(() => ({ inputs:window.__lab!.tape as Input[], hash:window.__lab!.hash() }))
  expect(capture.inputs[1]).toEqual(['right','down'])
  expect(capture.inputs).toHaveLength(19)
  expect(replay(createSim(42),capture).hash).toBe(capture.hash)
})

test('one stroke turns twice, then a d-pad tap',async ({ page }) => {
  await start(page)
  await page.mouse.move(150,300)
  await page.mouse.down()
  await page.mouse.move(126,300)
  await page.mouse.move(126,324)
  await page.mouse.up()
  await step(page,ticks(9))
  expect(await head(page)).toBe(209)
  await step(page,ticks(9))
  expect(await head(page)).toBe(229)
  await page.getByRole('button',{ name:'right' }).tap()
  await step(page,ticks(9))
  expect(await head(page)).toBe(230)
})

test('title, playing and records fit both orientations',async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('snake.records','{'))
  await open(page,'snake','test=1&lang=en&seed=42')
  for (const phase of ['title','playing','over']) {
    if (phase === 'playing') await step(page,[['start']])
    if (phase === 'over') await step(page,crash())
    expect((await state<State>(page)).phase).toBe(phase)
    for (const [width,height] of sizes) {
      await page.setViewportSize({ width,height })
      expect(await issues(page,'header a,header h1,button,canvas,aside b,aside span,h2'),phase+' '+width).toEqual([])
    }
  }
  await page.getByRole('button',{ name:'Records' }).tap()
  await expect(page.getByRole('dialog')).toContainText('No records yet')
  await page.getByText('Close').tap()
  await page.getByText('Start again').tap()
  expect((await state<State>(page)).phase).toBe('playing')
})

test('live pause stops the clock and ignores steering',async ({ page }) => {
  await open(page,'snake','lang=en&seed=42')
  await page.getByText('Start',{ exact:true }).tap()
  await expect(page.getByText('Swipe or press an arrow')).toBeVisible()
  await page.waitForTimeout(350)
  expect(await head(page)).toBe(210)
  await page.keyboard.press('ArrowUp')
  await page.waitForFunction(() => (window.__lab!.state() as State).body[0] !== 210)
  await page.keyboard.press('Escape')
  await expect(page.getByText('Resume')).toBeVisible()
  const before = await state<State>(page)
  await page.keyboard.press('ArrowLeft')
  await page.waitForTimeout(350)
  expect(await state(page)).toEqual(before)
  await page.getByText('Resume').tap()
  await expect.poll(() => head(page)).not.toBe(before.body[0])
  expect((await state<State>(page)).heading).toBe('up')
})

test('hiding the page pauses without auto-resuming',async ({ page }) => {
  await start(page)
  await step(page,[['up'],...ticks(5)])
  const before = await state(page)
  await page.evaluate(() => {
    Object.defineProperty(document,'hidden',{ value:true,configurable:true })
    document.dispatchEvent(new Event('visibilitychange'))
    Reflect.deleteProperty(document,'hidden')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByText('Resume')).toBeVisible()
  await step(page,ticks(10))
  expect(await state(page)).toEqual(before)
  await page.getByText('Resume').tap()
  await expect(page.getByText('Pause')).toBeVisible()
  await step(page,ticks(3))
  expect(await head(page)).toBe(190)
})

test('touch alone, including outside the board',async ({ page }) => {
  await open(page,'snake','test=1&seed=42&lang=en')
  await page.getByRole('button',{ name:/City/ }).tap()
  await page.getByText('Start',{ exact:true }).tap()
  expect((await state<State>(page)).place).toBe('city')
  const session = await page.context().newCDPSession(page)
  const touch = (type:'touchStart' | 'touchMove' | 'touchEnd',x=0,y=0) =>
    session.send('Input.dispatchTouchEvent',{ type,touchPoints:type === 'touchEnd' ? [] : [{ x,y }] })
  await touch('touchStart',60,90)
  await touch('touchMove',100,90)
  await touch('touchMove',100,130)
  await touch('touchEnd')
  await step(page,ticks(18))
  expect(await head(page)).toBe(231)
  await page.getByText('Pause').tap()
  const before = await state(page)
  await step(page,ticks(9))
  expect(await state(page)).toEqual(before)
  await page.getByText('Resume').tap()
  await expect(page.getByText('Pause')).toBeVisible()
  await step(page,ticks(90))
  await page.getByRole('button',{ name:'Records' }).tap()
  await expect(page.getByRole('dialog')).toContainText('No records yet')
  await page.getByText('Close').tap()
  await page.getByText('Start again').tap()
  expect((await state<State>(page)).phase).toBe('playing')
  expect(await page.evaluate(() => [scrollY,visualViewport?.scale,getSelection()?.toString()])).toEqual([0,1,''])
})

test('ten mounts release frames and canvases',async ({ page }) => {
  await visits(page,'snake',() => page.keyboard.press('Enter'))
})

test('a turn pressed just before pause survives it, even when sound cannot resume',async ({ page }) => {
  await page.addInitScript(() => {
    const Context = window.AudioContext
    window.AudioContext = class extends Context { constructor() { super(); Object.assign(window,{ audio:this }) } }
  })
  await start(page)
  const sound = () => page.evaluate(() => (Reflect.get(window,'audio') as AudioContext).state)
  await expect.poll(sound).toBe('running')
  await step(page,[['up'],...ticks(5)])
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('p')
  await page.evaluate(async () => {
    const audio = Reflect.get(window,'audio') as AudioContext
    audio.resume = () => new Promise(() => {})
    await audio.suspend()
  })
  await page.getByText('Resume').tap()
  await expect(page.getByText('Pause',{ exact:true })).toBeVisible()
  await step(page,ticks(3))
  expect(await head(page)).toBe(211)
  expect(await sound()).toBe('suspended')
})
