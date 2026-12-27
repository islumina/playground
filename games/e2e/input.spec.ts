import { project as workshop, height, width } from '../factory/geometry'
import { plots, tests } from '../mining/rules'
import type { State as Bench } from '../dicesmith/sim'
import { song } from '../rhythm/chart'
import { expect, test, type Page } from '@playwright/test'
import { state, step, open as visit } from './page'
import { fit, project, site } from '../mines/camera'
import type { State as Mines } from '../mines/sim'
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
async function installPad(page: Page) {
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
  return padControl(page)
}
async function padGame(page: Page, game: Game, query = '') {
  const pad = await installPad(page)
  await open(page,game,query)
  return pad
}
function padControl(page: Page) {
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
    const box = (await page.getByRole('button',{name:new RegExp('^'+name)}).boundingBox())!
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
  expect(await page.evaluate(() => window.__lab!.events)).toContain('stone')
  const sim = heist()
  try { expect(replay(sim,{inputs}).hash).toBe(hash) } finally { sim.dispose() }
})

test('racer starts on south, brakes and releases held gas on unplug', async ({page}) => {
  const pad = await padGame(page,'racer')
  await pad([0])
  await page.waitForFunction(() => (window.__lab!.state() as Race).cars[0]!.speed > 3)
  expect(await page.evaluate(() => window.__lab!.events)).toContainEqual(expect.objectContaining({type:'go'}))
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
  const mute = page.getByRole('button',{name:/Sound (on|off)/})
  await mute.focus()
  await expect(page.locator('button:focus-visible')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(mute).toHaveText('Sound off')
  await page.keyboard.press('Space')
  await expect(mute).toHaveText('Sound on')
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
  const mute = page.getByRole('button',{name:/Sound (on|off)/})
  await expect(mute).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(mute).toHaveText('Sound off')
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

async function play(page:Page, game:string, query='test=1&seed=42&lang=en') {
  const pad = await installPad(page)
  await visit(page,game,query)
  return async (...buttons:number[]) => {
    for (const button of buttons) { await pad([button]); await pad([]) }
  }
}

async function touchScreen(page:Page) {
  const session = await page.context().newCDPSession(page)
  return (type:'touchStart'|'touchMove'|'touchEnd', ...touchPoints:{x:number,y:number,id?:number}[]) =>
    session.send('Input.dispatchTouchEvent',{type,touchPoints})
}

test('snake pad starts, turns and hits the wall without restarting',async ({page}) => {
  const pad = await installPad(page)
  await visit(page,'snake','test=1&seed=42')
  await pad([9])
  await pad([15])
  await step(page,Array(9).fill([]))
  expect(await state(page)).toMatchObject({heading:'right'})
  await pad([0])
  await step(page,Array(100).fill([]))
  await pad([0])
  expect(await state(page)).toMatchObject({phase:'over',reason:'wall'})
})

test('sokoban pad clears the first bay',async ({page}) => {
  const press = await play(page,'sokoban')
  await press(0,15,15)
  expect(await state(page)).toMatchObject({phase:'cleared',moves:2})
})

test('sokoban swipes below the header without scrolling and buttons still click',async ({page}) => {
  const touch = await touchScreen(page)
  await visit(page,'sokoban','lang=en')
  await page.getByRole('button',{name:/Start/}).click()
  await page.evaluate(() => { document.body.style.minHeight = '200vh' })
  await touch('touchStart',{x:10,y:300})
  await touch('touchMove',{x:60,y:300})
  await touch('touchMove',{x:120,y:300})
  await touch('touchMove',{x:120,y:220})
  await touch('touchEnd')
  expect(await state(page)).toMatchObject({moves:2,facing:'up'})
  expect(await page.evaluate(() => scrollY)).toBe(0)
  const box = (await page.getByRole('button',{name:/undo/i}).boundingBox())!
  await touch('touchStart',{x:box.x+12,y:box.y+12})
  await touch('touchEnd')
  await expect.poll(() => state(page)).toMatchObject({moves:1})
})

test('mines pad opens, asks for a hint and leaves dialogs to their buttons',async ({page}) => {
  const press = await play(page,'mines','seed=42&level=1')
  await press(14,0,3)
  expect((await state<Mines>(page)).hint).not.toBeNull()
  expect(await page.evaluate(() => window.__lab!.events)).toEqual(['open','hint'])
  for (const key of ['Space','Enter']) {
    await page.keyboard.press('?')
    await expect(page.locator('dialog')).toBeVisible()
    await page.keyboard.press(key)
    await expect(page.locator('dialog')).toBeHidden()
  }
  for (const button of [1,9]) {
    await page.keyboard.press('?')
    await expect(page.locator('dialog')).toBeVisible()
    await press(button)
    await expect(page.locator('dialog')).toBeHidden()
  }
})

test('mines touch opens and flags without opening the mine',async ({page}) => {
  await visit(page,'mines')
  const touch = await touchScreen(page), to = fit((await page.locator('.board').boundingBox())!)
  async function tile(cell:number, hold=false) {
    const {x,y} = site(cell,to.sideways), at = project(x,y)
    await touch('touchStart',{x:to.x+at.x*to.scale,y:to.y+at.y*to.scale})
    if (hold) await expect.poll(async () => (await state<Mines>(page)).flags).toContain(cell)
    await touch('touchEnd')
  }
  await tile(38)
  const mine = (await state<Mines>(page)).mines[0]!
  await tile(mine,true)
  expect(await state(page)).toMatchObject({phase:'playing',flags:[mine]})
})

test('platformer drags to run while a second finger holds jump',async ({page}) => {
  await open(page,'platformer','?tape=1')
  await page.keyboard.press('Enter')
  const touch = await touchScreen(page)
  const box = (await page.locator('canvas').boundingBox())!
  const left = {x:box.x+box.width/4,y:box.y+box.height/2,id:1}
  const run = {...left,x:left.x+40}, jump = {...left,x:left.x+box.width/2,id:2}
  await touch('touchStart',left)
  await touch('touchMove',run)
  await touch('touchStart',run,jump)
  await expect.poll(() => page.evaluate(() => window.__lab!.tape!.at(-1))).toBe('rightJump')
  await touch('touchMove',left,jump)
  await expect.poll(() => page.evaluate(() => window.__lab!.tape!.at(-1))).toBe('jump')
  await touch('touchEnd')
})

test('heist dragging from the picture moves diagonally',async ({page}) => {
  await open(page,'heist','?tape=1')
  await page.keyboard.press('Enter')
  const touch = await touchScreen(page)
  const box = (await page.locator('canvas').boundingBox())!
  const x = box.x+box.width/2,y = box.y+box.height/2
  await touch('touchStart',{x,y})
  await touch('touchMove',{x:x+40,y:y-20})
  await expect.poll(() => page.evaluate(() => window.__lab!.tape)).toContain('up')
  await touch('touchEnd')
})

test('racer steers, centres and keeps the second finger on gas',async ({page}) => {
  await open(page,'racer')
  await page.keyboard.press('Enter')
  const touch = await touchScreen(page)
  const box = (await page.locator('canvas').boundingBox())!
  const pedal = (await page.getByRole('button',{name:'Gas'}).boundingBox())!
  const wheel = {x:box.x+box.width/2,y:box.y+box.height/2,id:1}
  const hold = {x:pedal.x+15,y:pedal.y+15,id:2}
  const mask = async () => (await state<Race>(page)).keys
  await touch('touchStart',wheel)
  await touch('touchStart',wheel,hold)
  await touch('touchMove',{...wheel,x:wheel.x-40},hold)
  await expect.poll(mask,{timeout:10000}).toBe(5)
  await touch('touchMove',wheel,hold)
  await expect.poll(mask).toBe(gas)
  await touch('touchEnd')
  await expect.poll(mask).toBe(0)
})

test('rhythm pad scores the first note',async ({page}) => {
  const pad = await padGame(page,'rhythm','?test=1')
  await pad([9])
  const first = song.charts.easy[0]!
  await step(page,[{songMs:first.songMs}])
  await pad([[14,13,2,1][first.lane]!])
  expect(await page.evaluate(() => window.__lab!.events)).toContain('perfect')
})

async function swipePicture(page:Page, selector:string) {
  const touch = await touchScreen(page)
  const box = (await page.locator(selector).boundingBox())!
  const x = box.x+box.width/2, y = box.y+box.height/2
  await touch('touchStart',{x,y})
  await touch('touchMove',{x,y:y-60})
  await touch('touchMove',{x,y:y+60})
  await touch('touchEnd')
}

for (const game of ['kite','skip','weather','fireflies','dice']) test(game+' ignores a swipe and plays one pad round',async ({page}) => {
  const pad = await installPad(page)
  await visit(page,game,'test=1&seed=42')
  const before = await state(page)
  await swipePicture(page,game === 'dice' ? '.tray' : '.stage')
  expect(await state(page)).toEqual(before)
  const press = async (button:number) => { await pad([button]); await pad([]) }
  if (game === 'dice') {
    await page.getByRole('slider').focus()
    await page.keyboard.press('Shift+ArrowRight')
    await expect(page.getByRole('slider')).toHaveValue('60')
    await page.keyboard.press('Shift+ArrowLeft')
    for (const button of [14,4,13,2]) await press(button)
  } else {
    await press(12)
    if (game !== 'kite') await press(15)
    if (game === 'fireflies') await press(2)
  }
  await press(0)
  expect(await state(page)).toMatchObject(game === 'dice'
    ? {phase:'rolling',last:{side:'under',line:61,stake:10}}
    : {phase:'playing',stake:25})
  if (game === 'kite') await step(page,Array(10).fill({type:'tick'}))
  if (game === 'skip') expect(await state(page)).toMatchObject({last:{target:250}})
  if (game === 'weather') expect(await state(page)).toMatchObject({last:{pick:1}})
  if (game === 'fireflies') expect(await state(page)).toMatchObject({last:{picks:expect.arrayContaining([0])}})
  await pad([9])
  await pad([9])
  expect(await state(page)).toMatchObject({phase:'ready',round:1})
})

test('tide swipes only during play, once per touch',async ({page}) => {
  const press = await play(page,'tide')
  await swipePicture(page,'.stage')
  await expect(page.locator('.stake span')).toHaveText('10')
  await press(9)
  await swipePicture(page,'.stage')
  expect(await state(page)).toMatchObject({stake:10,last:{cards:[expect.any(Number),expect.any(Number)]}})
  await expect(page.locator('.stake span')).toHaveText('10')
})

test('tide pad deals, guesses and settles',async ({page}) => {
  const press = await play(page,'tide')
  await press(0,12)
  expect(await state(page)).toMatchObject({round:1,last:{cards:[expect.any(Number),expect.any(Number)]}})
  if (await page.evaluate(() => window.__lab!.phase === 'playing')) await press(9)
  expect(await state(page)).toMatchObject({phase:'ready',round:1})
})

for (const [index,name] of ['kiln','orchard','fox'].entries()) test(name+' ignores a swipe and spins once on the pad',async ({page}) => {
  const pad = await installPad(page)
  await page.goto('/games/slots/?test=1&lang=en')
  const spin = page.locator('.spin')
  await expect(spin).toBeEnabled({timeout:30000})
  if (index) {
    await pad([index === 1 ? 5 : 4])
    await pad([])
    await expect(page.locator('.tab').nth(index)).toHaveAttribute('aria-pressed','true')
    await expect(spin).toBeEnabled({timeout:30000})
  }
  const rounds = () => page.evaluate(name => Reflect.get(window,'__slots').store.save.rounds[name] ?? 0,name)
  await swipePicture(page,'.table')
  expect(await rounds()).toBe(0)
  await page.locator('.tools button').first().click()
  await expect(page.locator('dialog')).toBeVisible()
  await pad([1])
  await expect(page.locator('dialog')).toBeHidden()
  await pad([12])
  await expect(page.locator('.bet b')).toHaveText('200')
  await pad([0])
  await expect(spin).toHaveClass(/busy/)
  await page.evaluate(async () => {
    const {session} = Reflect.get(window,'__slots')
    for (let i=0;i<4000 && session.phase()==='playing';i++) {
      session.step(200)
      await new Promise(done => setTimeout(done,0))
    }
  })
  await pad([0])
  await expect(spin).not.toHaveClass(/busy/)
  expect(await rounds()).toBe(1)
})

test('mining pad moves to a neighbour, digs, sells and builds',async ({page}) => {
  const press = await play(page,'mining')
  const initial = tests(42)[0]!, from = plots[initial]!
  const right = plots.some(p => p.r === from.r && p.q === from.q+1)
  const beside = plots.findIndex(p => p.r === from.r && p.q === from.q+(right?1:-1))
  await press(right?15:14,0,9,0,1,right?14:15,2)
  expect(await state(page)).toMatchObject({phase:'open',day:1,ore:0,rigs:[beside,initial]})
  await press(3)
  expect(await page.evaluate(() => window.__lab!.events)).toEqual(expect.arrayContaining(['build','dig','dawn','sell']))
})

test('dicesmith pad throws, follows a hint to a fair set and starts the next',async ({page}) => {
  const press = await play(page,'dicesmith')
  await press(9)
  expect((await state<Bench>(page)).thrown).toHaveLength(2)
  await press(3,15)
  const {owners,hint} = await state<Bench>(page)
  let row = 0, col = 0
  for (const n of hint!) {
    const die = owners[n-1]!, at = owners.slice(0,n-1).filter(owner => owner === die).length
    if (row !== die) await press(die ? 13 : 12)
    row = die
    while (col !== at) { await press(at>col ? 15 : 14); col += Math.sign(at-col) }
    await press(0)
  }
  expect(await state(page)).toMatchObject({phase:'fair',trail:[hint]})
  await press(0)
  expect(await state(page)).toMatchObject({phase:'numbering',round:1})
})

test('mining and dicesmith pick by touch',async ({page}) => {
  const touch = await touchScreen(page)
  await page.setViewportSize({width:390,height:844})
  await visit(page,'mining')
  await touch('touchStart',{x:126,y:232})
  await touch('touchEnd')
  await page.locator('.go').click()
  expect(await state(page)).toMatchObject({rigs:[0]})
  await page.setViewportSize({width:1280,height:800})
  await visit(page,'dicesmith')
  const box = (await page.locator('.bench').boundingBox())!
  for (const dy of [-70,90]) {
    await touch('touchStart',{x:box.x+box.width/2,y:box.y+box.height/2+dy})
    await touch('touchEnd')
  }
  expect((await state<Bench>(page)).trail).toHaveLength(1)
})

test('tower pad selects the nearest site, builds, upgrades and launches a wave',async ({page}) => {
  const press = await play(page,'tower')
  await press(0,15)
  await expect(page.getByRole('button',{name:'Site 2'})).toHaveAttribute('aria-pressed','true')
  await press(0,0,9)
  expect(await state(page)).toMatchObject({phase:'wave',wave:1,gold:30})
  await press(9)
  await expect(page.locator('h2')).toHaveText('Paused')
  await press(9,1)
  expect(await state(page)).toMatchObject({phase:'wave',gold:97})
  await page.keyboard.press('Numpad3')
  await expect(page.getByRole('button',{name:'Site 3'})).toHaveAttribute('aria-pressed','true')
})

test('factory pad builds a working line and ships the first order',async ({page}) => {
  const press = await play(page,'factory')
  // The first selectable tile is 6. Build on 11, 12 and 13.
  await press(0,15,13,0,15,5,0,2,3,15,4,0,9)
  expect(await state(page)).toMatchObject({phase:'running'})
  await step(page,Array(2000).fill('tick'))
  expect(await state(page)).toMatchObject({phase:'clear',planks:3})
  await press(9)
  expect(await state(page)).toMatchObject({level:1,phase:'building'})
})

test('factory touch places the chosen tool on the tapped tile',async ({page}) => {
  await visit(page,'factory','test=1')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Numpad2')
  const touch = await touchScreen(page), box = (await page.locator('canvas').boundingBox())!
  const p = workshop(12,0)
  await touch('touchStart',{x:box.x+p.x*box.width/width,y:box.y+p.y*box.height/height})
  await touch('touchEnd')
  expect(await state(page)).toMatchObject({machines:expect.arrayContaining([expect.objectContaining({kind:'Saw'})])})
})
