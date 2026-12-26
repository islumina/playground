import { createLoop } from 'aiecsjs/loop'
import { createEmitter } from 'aieventjs'
import { createRuntime, setup } from 'aifsmjs'
import type { Application } from 'pixi.js'
import { playRound } from '../core/engine.ts'
import type { createStore } from '../core/store.ts'
import { number } from '../core/text.ts'
import type { Game } from '../games/index.ts'
import type { createSound } from '../platform/sound.ts'
import { createScreen, type Room, type Screen } from './screen.ts'
import type { ShowEvents } from './show.ts'

export type Phase = 'loading' | 'failed' | 'idle' | 'playing'
type Signal = { type: 'READY' } | { type: 'FAIL' } | { type: 'PLAY' } | { type: 'DONE' } | { type: 'LOAD' }

const machine = setup<object, Signal>().defineMachine({
  id: 'round',
  initial: 'loading',
  context: {},
  states: {
    loading: { on: { READY: { target: 'idle' }, FAIL: { target: 'failed' } } },
    failed: { on: { LOAD: { target: 'loading' } } },
    idle: { on: { PLAY: { target: 'playing' }, LOAD: { target: 'loading' } } },
    playing: { on: { DONE: { target: 'idle' } } },
  },
})

type Events = ShowEvents & { phase: Phase, points: number }

/** Runs one game at a time on one canvas: load, play, switch. Points are booked before the show starts. */
export function createSession(app: Application, options: {
  store: ReturnType<typeof createStore>
  sound: ReturnType<typeof createSound>
  games: Readonly<Record<string, Game>>
  still: boolean
  /** Hold the clock, so tests can move it with step(). */
  held: boolean
}) {
  const { store, sound, games, still, held } = options
  const events = createEmitter<Events>()
  const state = createRuntime(machine, {})
  const phase = () => state.getSnapshot().value as Phase
  const send = (type: Signal['type']) => { state.send({ type } as Signal); events.emit('phase', phase()) }
  let screen: Screen | null = null
  let name = ''
  let bet: number = store.save.bet
  let size: { width: number, height: number, room: Room } | null = null
  let disposed = false
  const lastTick: Record<string, number> = {}
  events.on('sound', ({ name: clip, rate }) => {
    // Many things can land in the same moment; one clip per 45 ms is enough to hear them.
    const now = performance.now()
    if (now - (lastTick[clip] ?? 0) < 45) return
    lastTick[clip] = now
    sound.play(clip, rate ? { rate } : {})
  })
  const advance = (ms: number) => screen?.update(ms)
  const draw = () => screen?.draw()
  const loop = createLoop({ fixed: 1 / 120, maxSubSteps: 12, onUpdate: dt => advance(dt * 1000), onRender: draw })

  /** Shows a quiet grid until the first round: the last one played, or round 0 of the seed without its pay. */
  function opening(game: Game) {
    const last = store.save.past[name]?.[0]
    const { steps } = playRound(game.math, last ? last.seed ?? store.save.seed : '0'.repeat(64), last?.round ?? 0)
    const first = steps[0]!
    return first.type === 'spin' ? first.grid : []
  }

  async function show(round: number, stake: number, seed = store.save.seed) {
    const game = games[name]!
    bet = stake
    const result = playRound(game.math, seed, round)
    send('PLAY')
    screen!.clock.speed = 1
    await screen!.show(result)
    if (disposed) return
    send('DONE')
    return result
  }

  return {
    events,
    phase,
    async load(next: string) {
      const game = games[next]
      if (!game || (name && phase() !== 'idle' && phase() !== 'failed')) return
      if (name) send('LOAD')
      screen?.dispose()
      screen = null
      name = next
      sound.use(next, game.theme.sounds)
      app.renderer.background.color = game.theme.background
      const made = await createScreen(app, {
        math: game.math, theme: game.theme, still, emit: (type, payload) => events.emit(type, payload as never),
        amount: hundredths => number.format(hundredths * bet / 100),
      }).catch((error: unknown) => {
        if (!disposed) { app.render(); send('FAIL') }
        throw error
      })
      if (disposed) { made.dispose(); return }
      screen = made
      // Only a game that opened is worth coming back to after a refresh.
      store.set({ game: next })
      if (size) screen.layout(size.width, size.height, size.room)
      screen.rest(opening(game))
      advance(0)
      draw()
      if (!held) loop.start()
      send('READY')
    },
    layout(width: number, height: number, room: Room) {
      size = { width, height, room }
      screen?.layout(width, height, room)
      advance(0)
      draw()
    },
    async spin() {
      if (phase() === 'playing') { screen!.clock.speed = 3.5; return }
      if (phase() !== 'idle') return
      store.sync()
      events.emit('points', store.save.points)
      if (store.save.points < store.save.bet) return
      const round = store.save.rounds[name] ?? 0
      const stake = store.save.bet
      const before = store.save.points
      store.book(name, round, stake, playRound(games[name]!.math, store.save.seed, round).pay)
      events.emit('points', before - stake)
      await show(round, stake)
    },
    /** Shows a past round again. No points move. */
    async replay(round: number, stake: number, seed?: string) {
      if (phase() === 'idle') await show(round, stake, seed)
    },
    look: (x: number, y: number) => screen?.look(x, y),
    step(ms: number) {
      for (let left = ms; left > 0; left -= 1000 / 120) advance(Math.min(left, 1000 / 120))
      draw()
    },
    dispose() {
      disposed = true
      loop.stop()
      screen?.dispose()
      events.dispose()
    },
  }
}
export type Session = ReturnType<typeof createSession>
