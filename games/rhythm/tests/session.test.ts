import { afterEach, expect, test, vi } from 'vitest'
import { play } from '../bot'
import { song } from '../chart'
import { connect } from '../game'
import type { State } from '../sim'

const audio = vi.hoisted(() => ({
  context:Object.assign(new EventTarget(),{state:'running'}),
  read:vi.fn(() => 0), unlock:vi.fn(async () => {}), resume:vi.fn(),
}))
vi.mock('howler', () => ({ Howler:{ ctx:audio.context } }))
vi.mock('#platform', () => ({ createStage:() => ({app:Promise.resolve({}),dispose() {}}) }))
vi.mock('../view', () => ({ createView:() => ({draw() {},dispose() {}}) }))
vi.mock('../music', () => ({ music:() => ({
  bank:{load:async () => ({failed:[]}),audio,sound:() => undefined},
  read:audio.read, resume:audio.resume, start:async () => {}, pause() {}, stop() {}, dispose() {},
}) }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

async function session() {
  vi.useFakeTimers()
  vi.stubGlobal('window',{})
  vi.stubGlobal('document',Object.assign(new EventTarget(),{hidden:false}))
  audio.context.state = 'running'
  const error = vi.fn(), reset = vi.fn(), update = vi.fn<(s: State) => void>()
  const game = connect({} as HTMLCanvasElement,{reset,update,progress() {},error,offset:() => 0})
  await vi.advanceTimersByTimeAsync(0)
  const lab = window.__lab!
  expect(lab.ready).toBe(true)
  const state = () => lab.state() as State
  function block() {
    audio.context.state = 'suspended'
    let resolve!: () => void
    audio.unlock.mockReturnValueOnce(new Promise<void>(done => { resolve = done }))
    return () => { audio.context.state = 'running'; resolve() }
  }
  return {game,reset,state,block,error,update}
}

async function firstHold(game: ReturnType<typeof connect>) {
  await game.start('easy')
  const hold = song.charts.easy.find(n => n.hold)!
  for (const hit of play(song,'easy')) {
    if (hit.songMs > hold.songMs) break
    audio.read.mockReturnValue(hit.songMs)
    game.press(hit.lane,hit.down)
  }
  return hold
}

test('F3 pausing a hold does not judge it and a released lane can be pressed again', async () => {
  const {game,reset,state,update} = await session()
  const hold = await firstHold(game)
  const {combo,perfect} = state()
  const lane = () => state().lanes[hold.lane]!
  expect(lane().holding).toBe(true)
  audio.read.mockReturnValue(hold.songMs + 100)
  reset.mockImplementation(() => game.press(hold.lane,false))
  game.pause()
  expect(state()).toMatchObject({phase:'paused',miss:0,combo,perfect})
  game.press(hold.lane,false)
  expect(update.mock.lastCall![0].lanes[hold.lane]!.pressed).toBe(false)
  await game.resume()
  expect(lane()).toMatchObject({holding:true,pressed:false})
  game.press(hold.lane,true)
  expect(lane().pressed).toBe(true)
  audio.read.mockReturnValue(hold.songMs + hold.hold)
  game.press(hold.lane,false)
  expect(state()).toMatchObject({miss:0,perfect:perfect+1})
  game.dispose()
})

test('F3 a tap released in pause does not swallow the next note', async () => {
  const {game,state} = await session()
  await game.start('easy')
  const {lane,songMs} = song.charts.easy[0]!
  game.press(lane,true)
  game.pause()
  game.press(lane,false)
  await game.resume()
  expect(state().lanes[lane]!.pressed).toBe(false)
  audio.read.mockReturnValue(songMs)
  game.press(lane,true)
  expect(state().perfect).toBe(1)
  game.press(lane,false)
  expect(state().lanes[lane]!.pressed).toBe(false)
  game.dispose()
})

for (const cancel of ['title','pause','dispose'] as const) test(`F4 ${cancel} cancels a pending start`, async () => {
  const {game,state,block,error} = await session()
  const release = block()
  const start = game.start('hard')
  game[cancel]()
  release()
  await start
  expect(error).not.toHaveBeenCalled()
  if (cancel !== 'dispose') {
    expect(state().phase).toBe('title')
    game.dispose()
  }
})

test('F4 a newer start wins even when the first unlock finishes last', async () => {
  const {game,state,block} = await session()
  const release = block()
  const start = game.start('hard')
  audio.context.state = 'running'
  await game.start('easy')
  release()
  await start
  expect(state()).toMatchObject({phase:'playing',difficulty:'easy'})
  game.dispose()
})

for (const cancel of ['title','pause','dispose','start','resume'] as const)
  test(`F5 ${cancel} invalidates the previous resume`, async () => {
    const {game,state,block,error} = await session()
    await game.start('easy')
    game.pause()
    const release = block()
    const resume = game.resume()
    if (cancel === 'start') await game.start('hard')
    else await game[cancel]()
    error.mockClear()
    release()
    await resume
    expect(error).not.toHaveBeenCalled()
    expect(audio.resume).not.toHaveBeenCalled()
    if (cancel !== 'dispose') {
      expect(state().phase).toBe(cancel === 'title' ? 'title' : 'paused')
      game.dispose()
    }
  })

test('F5 a resume supersedes a pending restart', async () => {
  const {game,state,block} = await session()
  await game.start('easy')
  game.pause()
  const release = block()
  const restart = game.start('hard')
  audio.context.state = 'running'
  await game.resume()
  release()
  await restart
  expect(state()).toMatchObject({phase:'playing',difficulty:'easy'})
  game.dispose()
})

test('F3 pause never advances past a hold deadline', async () => {
  const {game,state} = await session()
  const hold = await firstHold(game)
  audio.read.mockReturnValue(hold.songMs + hold.hold + song.windows.miss + 1)
  game.pause()
  expect(state()).toMatchObject({phase:'paused',miss:0})
  game.dispose()
})

test('a hold taken up again during pause is lit after resuming', async () => {
  const {game,state} = await session()
  const hold = await firstHold(game)
  game.pause()
  game.press(hold.lane,false)
  game.press(hold.lane,true)
  await game.resume()
  expect(state().lanes[hold.lane]).toMatchObject({holding:true,pressed:true})
  audio.read.mockReturnValue(hold.songMs + hold.hold)
  game.press(hold.lane,false)
  expect(state().miss).toBe(0)
  game.dispose()
})
