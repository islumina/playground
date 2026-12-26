import { expect, test, type Page } from '@playwright/test'
import { replay } from '../../src/core/replay'
import { createSim as platformer, type Input as SkyInput } from '../platformer/sim'
import { createSim as heist, type Input as HeistInput, type State as Harbour } from '../heist/sim'
import { gas, type State as Race } from '../racer/sim'
import type { State as Song } from '../rhythm/sim'

type Game = 'platformer' | 'heist' | 'racer' | 'rhythm' | 'sokoban'
async function open(page: Page, game: Game, query = '') {
  await page.goto('/games/' + game + '/' + query)
  await page.waitForFunction(() => window.__lab?.ready)
  expect(await page.evaluate(() => window.__lab!.phase)).toBe('title')
  if (!query.includes('tape=1')) expect(await page.evaluate(() => 'tape' in window.__lab!)).toBe(false)
}

test('racer releases the accelerator with Ctrl held', async ({page}) => {
  await open(page,'racer')
  await page.keyboard.press('Enter')
  await page.keyboard.down('ArrowUp')
  await page.waitForFunction(mask => (window.__lab!.state() as Race).keys === mask, gas)
  await page.keyboard.down('Control')
  await page.keyboard.up('ArrowUp')
  await expect.poll(() => page.evaluate(() => (window.__lab!.state() as Race).keys)).toBe(0)
})

test('heist returns to held up after a left tap', async ({page}) => {
  await open(page,'heist')
  await page.keyboard.press('Enter')
  await page.evaluate(async () => {
    const player = () => (window.__lab!.state() as Harbour).player
    const send = (type: string, code: string) => dispatchEvent(new KeyboardEvent(type,{code,key:code}))
    send('keydown','ArrowUp')
    while (!player().left) await new Promise(requestAnimationFrame)
    send('keydown','ArrowLeft')
    send('keyup','ArrowLeft')
  })
  await expect.poll(() => page.evaluate(() => (window.__lab!.state() as Harbour).player.y)).toBeLessThan(11)
})

test('rhythm releases a lane on blur', async ({page}) => {
  await open(page,'rhythm','?test=1')
  await page.keyboard.press('Enter')
  await page.keyboard.down('d')
  const held = () => page.evaluate(() => (window.__lab!.state() as Song).lanes[0]!.pressed)
  expect(await held()).toBe(true)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  expect(await held()).toBe(false)
})

test('sokoban follows physical D on another layout', async ({page}) => {
  await open(page,'sokoban')
  await page.keyboard.press('Enter')
  await page.evaluate(() => {
    for (const type of ['keydown','keyup']) dispatchEvent(new KeyboardEvent(type,{code:'KeyD',key:'ё'}))
  })
  expect(await page.evaluate(() => window.__lab!.state())).toMatchObject({moves:1,facing:'right'})
})

declare global {
  interface Window { setPad(buttons: number[] | null, axes: number[]): void }
}
async function padGame(page: Page, game: Game, query = '') {
  await page.addInitScript(() => {
    let device: object | null
    window.setPad = (buttons,axes) => {
      device = buttons && { index:0, mapping:'standard', connected:true, axes,
        buttons:Array.from({length:16},(_,i) => ({pressed:buttons.includes(i)})) }
      if (!device) dispatchEvent(new Event('gamepaddisconnected'))
    }
    window.setPad([],[])
    Object.defineProperty(navigator,'getGamepads',{value:() => [device]})
  })
  await open(page,game,query)
  return async (buttons: number[] | null, axes: number[] = []) => page.evaluate(async data => {
    window.setPad(data.buttons,data.axes)
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
  },{buttons,axes})
}

test('platformer records a slide from right to left without lifting', async ({page}) => {
  await open(page,'platformer','?tape=1')
  await page.keyboard.press('Enter')
  const session = await page.context().newCDPSession(page)
  for (const [type,name] of [['touchStart','right'],['touchMove','left']] as const) {
    const box = (await page.getByRole('button',{name,exact:true}).boundingBox())!
    await session.send('Input.dispatchTouchEvent',{type,touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]})
    await expect.poll(() => page.evaluate(() => window.__lab!.tape!.at(-1))).toBe(name)
  }
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await session.detach()
})

test('platformer live pad tape includes jump, motion and pause and replays in Node', async ({page}) => {
  const pad = await padGame(page,'platformer','?tape=1')
  await pad([0])
  await pad([])
  await pad([15,0])
  await page.waitForFunction(() => window.__lab!.events.includes('jump'))
  await pad([9])
  const {inputs,hash,phase} = await page.evaluate(() => ({
    inputs:window.__lab!.tape as SkyInput[], hash:window.__lab!.hash(), phase:window.__lab!.phase,
  }))
  expect(phase).toBe('paused')
  expect(inputs).toEqual(expect.arrayContaining(['next','rightJump','pause']))
  const sim = platformer()
  try { expect(replay(sim,{inputs}).hash).toBe(hash) } finally { sim.dispose() }
})

test('heist live pad tape includes a stick move and throw and replays in Node', async ({page}) => {
  const pad = await padGame(page,'heist','?tape=1')
  await pad([9])
  await pad([], [0,-1])
  await page.waitForFunction(() => (window.__lab!.state() as Harbour).player.y < 12)
  await pad([0])
  const {inputs,hash} = await page.evaluate(() => ({
    inputs:window.__lab!.tape as HeistInput[], hash:window.__lab!.hash(),
  }))
  expect(inputs).toEqual(expect.arrayContaining(['next','up','throw']))
  const sim = heist()
  try { expect(replay(sim,{inputs}).hash).toBe(hash) } finally { sim.dispose() }
})

test('racer starts on south, brakes and releases held gas on unplug', async ({page}) => {
  const pad = await padGame(page,'racer')
  await pad([0])
  await page.waitForFunction(() => (window.__lab!.state() as Race).cars[0]!.speed > 3)
  await pad([6])
  const mask = () => page.evaluate(() => (window.__lab!.state() as Race).keys)
  await expect.poll(mask).toBe(8)
  await pad([7])
  await expect.poll(mask).toBe(gas)
  await pad(null)
  await expect.poll(mask).toBe(0)
})

test('rhythm starts with the pad, plays four lanes and pauses', async ({page}) => {
  const pad = await padGame(page,'rhythm','?test=1')
  await pad([0])
  await pad([14,13,2,1])
  await expect(page.locator('.pads .lit')).toHaveCount(4)
  await pad([])
  await expect(page.locator('.pads .lit')).toHaveCount(0)
  await pad([9])
  expect(await page.evaluate(() => window.__lab!.phase)).toBe('paused')
})

test('blocked rhythm audio prompts for a gesture and retries', async ({page}) => {
  const pad = await padGame(page,'rhythm')
  const restore = await page.evaluateHandle(() => {
    const original = Object.getOwnPropertyDescriptors(AudioContext.prototype)
    Object.defineProperties(AudioContext.prototype,{
      state:{configurable:true,get:() => 'suspended'},
      resume:{configurable:true,value:() => new Promise<void>(() => {})},
    })
    return () => {
      Reflect.deleteProperty(AudioContext.prototype,'state')
      Reflect.deleteProperty(AudioContext.prototype,'resume')
      Object.defineProperties(AudioContext.prototype,original)
    }
  })
  await pad([9])
  await expect(page.getByRole('alert')).toContainText('Enter')
  await restore.evaluate(fn => fn())
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => window.__lab!.phase === 'playing')
})

test('sokoban pad moves, undoes, redoes and restarts', async ({page}) => {
  const pad = await padGame(page,'sokoban')
  await pad([9])
  for (const [button,moves] of [[15,1],[2,0],[3,1],[8,0]] as const) {
    await pad([button])
    expect(await page.evaluate(() => window.__lab!.state())).toMatchObject({phase:'playing',moves})
  }
})

test('sokoban undoes several moves with one held pad button', async ({page}) => {
  const pad = await padGame(page,'sokoban')
  await pad([9])
  for (const button of [14,15,14,15]) await pad([button])
  const state = () => page.evaluate(() => window.__lab!.state())
  expect(await state()).toMatchObject({moves:4})
  await pad([2])
  await expect.poll(state).toMatchObject({moves:0})
  await pad([])
})

test('permissions policy denial leaves keyboard controls usable', async ({page}) => {
  const errors: string[] = []
  page.on('pageerror',error => errors.push(error.message))
  await page.addInitScript(() => {
    Object.defineProperty(navigator,'getGamepads',{value:() => { throw new DOMException('Denied','SecurityError') }})
  })
  await open(page,'platformer')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Space')
  await page.waitForFunction(() => window.__lab!.events.includes('jump'))
  expect(errors).toEqual([])
})

test('cancelled touch releases the lane before the next tap', async ({page}) => {
  await open(page,'rhythm','?test=1')
  await page.keyboard.press('Enter')
  const button = page.locator('.pads button').first()
  const box = (await button.boundingBox())!
  const session = await page.context().newCDPSession(page)
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+10,y:box.y+10}]})
  await expect(button).toHaveClass(/lit/)
  await session.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]})
  await expect(button).not.toHaveClass(/lit/)
  await session.detach()
})

test('editing, sliders and visible button focus retain browser keys', async ({page}) => {
  await open(page,'platformer','?test=1')
  const taken = await page.evaluate(() => {
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()
    function press(target: HTMLElement, code: string) {
      return ['keydown','keyup'].map(type => !target.dispatchEvent(
        new KeyboardEvent(type,{code,bubbles:true,cancelable:true})))
    }
    const typing = press(field,'KeyA')
    field.type = 'range'
    const arrow = press(field,'ArrowLeft')
    const letter = press(field,'KeyA')
    return {typing,arrow,letter}
  })
  expect(taken).toEqual({typing:[false,false],arrow:[false,false],letter:[true,true]})
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const mute = page.getByRole('button',{name:'Mute'})
  await mute.focus()
  await expect(page.locator('button:focus-visible')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(mute).toHaveAttribute('aria-pressed','true')
  await page.keyboard.press('Space')
  await expect(mute).toHaveAttribute('aria-pressed','false')
  expect(await page.evaluate(() => window.__lab!.phase)).toBe('title')
})

test('mouse focus does not take Space after resuming platformer', async ({page}) => {
  await open(page,'platformer')
  await page.getByRole('button',{name:/Start/}).click()
  await page.getByRole('button',{name:/Pause/}).click()
  await page.getByRole('button',{name:/Resume/}).first().click()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect.poll(() => page.evaluate(() => window.__lab!.events)).toContain('jump')
  expect(await page.evaluate(() => window.__lab!.phase)).toBe('playing')
})

test('Tab then Enter activates the focused button once', async ({page}) => {
  await open(page,'platformer')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const mute = page.getByRole('button',{name:'Mute'})
  await expect(mute).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(mute).toHaveAttribute('aria-pressed','true')
  expect(await page.evaluate(() => window.__lab!.phase)).toBe('title')
})

for (const change of ['removed','disabled']) test(`mouse up releases a ${change} lane`, async ({page}) => {
  await open(page,'rhythm','?test=1')
  await page.keyboard.press('Enter')
  const button = page.locator('.pads button').first()
  await button.hover()
  await page.mouse.down()
  const held = () => page.evaluate(() => (window.__lab!.state() as Song).lanes[0]!.pressed)
  expect(await held()).toBe(true)
  await button.evaluate((node, change) => {
    if (change === 'removed') node.remove()
    else node.setAttribute('disabled','')
  },change)
  // WebKit lets go when the node leaves the page, Chromium when the finger lifts.
  await page.mouse.up()
  expect(await held()).toBe(false)
})
