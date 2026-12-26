import { initialSnapshot, setup, step as transition } from 'aifsmjs'
import { levels, height, tile, width } from './levels'

export const physics = {
  hz: 60, speed: 4, acceleration: .5, gravity: .5, jump: 11, cut: 5, terminal: 16,
  grace: 6, buffer: 7, half: 10, tall: 27, bounce: 9, bugHalf: 12, bugHeight: 20,
  patrol: 32, ferryHalf: 80, travel: 160, ferrySpeed: 2, spikeHeight: 19, inset: 4,
  coinRadius: 9, gateHeight: 96, lead: 16,
}
const p = physics
export type Input = 'next' | 'pause' | 'idle' | 'left' | 'right' | 'jump' | 'leftJump' | 'rightJump'
export type Cue = 'start' | 'jump' | 'coin' | 'flag' | 'stomp' | 'death' | 'clear'
const play = { target: 'playing' } as const
const flow = setup<{}, { type: 'play' | 'die' | 'pause' | 'clear' | 'finish' }>().defineMachine({
  id: 'sky', initial: 'title', context: {},
  states: {
    title: { on: { play } }, cleared: { on: { play } }, finished: { on: { play } },
    dead: { on: { play } }, paused: { on: { pause: play } },
    playing: { on: { die: { target: 'dead' }, pause: { target: 'paused' },
      clear: { target: 'cleared' }, finish: { target: 'finished' } } },
  },
})
type Level = typeof levels[number]
function spawn(l: Level, saved = false, coins = 0) {
  return { ...(saved ? l.flag : l.start), saved, coins, tick: 0, crushed: l.bugs.map(() => 0),
    vx: 0, vy: 0, grounded: true, riding: false, held: false, grace: p.grace, buffer: 0, facing: 1 }
}
type Body = ReturnType<typeof spawn>
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))
const cell = (n: number) => Math.floor(n / tile)

export function camera(l: Level, s: Body) {
  return clamp(s.x - width / 2 + s.vx * p.lead, 0, l.span - width)
}
export function ferryX(l: Level, tick: number) {
  return (l.ferry?.x ?? 0) + p.travel - Math.abs(tick * p.ferrySpeed % (2 * p.travel) - p.travel)
}
export function bug(l: Level, i: number, s: Body) {
  const origin = l.bugs[i]!
  const hit = s.crushed[i]
  const t = ((hit || s.tick) + p.patrol) % (4 * p.patrol)
  return { x: origin.x + p.patrol - Math.abs(t - 2 * p.patrol), y: origin.y,
    vx: hit ? 0 : t < 2 * p.patrol ? 1 : -1, vy: 0, grounded: true, dead: !!hit }
}

// Coordinates are at the centre of the feet. Each axis travels less than one tile per tick.
function move(s: Body, l: Level, input: Input, cues: Cue[]) {
  const held = input === 'jump' || input.endsWith('Jump')
  const dir = input.startsWith('right') ? 1 : input.startsWith('left') ? -1 : 0
  s.vx += clamp(dir * p.speed - s.vx, -p.acceleration, p.acceleration)
  if (s.vx) s.facing = Math.sign(s.vx)
  s.buffer = held && !s.held ? p.buffer : Math.max(0, s.buffer - 1)
  if (s.buffer && s.grace) {
    s.vy = -p.jump
    s.buffer = s.grace = 0
    cues.push('jump')
  }
  if (!held && s.held) s.vy = Math.max(s.vy, -p.cut)
  s.held = held
  const oldFerry = ferryX(l, s.tick)
  const ferry = ferryX(l, ++s.tick)
  const dx = s.vx + (s.riding ? ferry - oldFerry : 0)
  s.x = clamp(s.x + dx, p.half, l.span - p.half)
  const edge = dx > 0 ? Math.ceil((s.x + p.half) / tile) - 1 : cell(s.x - p.half)
  for (let row = cell(s.y - p.tall); row < Math.ceil(s.y / tile); row++) {
    if (l.grid[row]?.[edge] === '#') {
      s.x = dx > 0 ? edge * tile - p.half : (edge + 1) * tile + p.half
      s.vx = 0
    }
  }
  const before = s.y
  s.vy = Math.min(p.terminal, s.vy + p.gravity)
  s.y += s.vy
  s.grounded = s.riding = false
  const left = cell(s.x - p.half), right = Math.ceil((s.x + p.half) / tile)
  const row = cell(s.vy < 0 ? s.y - p.tall : s.y)
  for (let col = left; col < right; col++) {
    const c = l.grid[row]?.[col]
    if (s.vy < 0 && c === '#') {
      s.y = (row + 1) * tile + p.tall
      s.vy = 0
      break
    }
    if (before <= row * tile && s.y >= row * tile && (c === '#' || c === '=')) {
      s.y = row * tile
      s.grounded = true
    }
  }
  if (l.ferry && before <= l.ferry.y && s.y >= l.ferry.y && Math.abs(s.x - ferry) < p.ferryHalf + p.half) {
    s.y = l.ferry.y
    s.grounded = s.riding = true
  }
  if (s.grounded) s.vy = 0
  for (let col = left; col < right; col++) {
    const base = Math.ceil(s.y / tile)
    if (l.grid[base - 1]?.[col] === '^' && s.y > base * tile - p.spikeHeight &&
        s.x + p.half > col * tile + p.inset && s.x - p.half < (col + 1) * tile - p.inset) return 'die'
  }
  if (s.y > height + p.tall) return 'die'
  for (let i = 0; i < l.bugs.length; i++) {
    const b = bug(l, i, s)
    if (b.dead || Math.abs(b.x - s.x) >= p.half + p.bugHalf || s.y - p.tall >= b.y || s.y < b.y - p.bugHeight) continue
    if (before > b.y - p.bugHeight || s.vy <= 0) return 'die'
    s.crushed = s.crushed.with(i, s.tick)
    s.y = b.y - p.bugHeight
    s.vy = -p.bounce
    s.grounded = s.riding = false
    s.grace = 0
    cues.push('stomp')
  }
  s.grace = s.grounded ? p.grace : Math.max(0, s.grace - 1)
  l.coins.forEach(({ x, y }, i) => {
    if (!(s.coins & (1 << i)) && Math.abs(x - s.x) < p.half + p.coinRadius &&
        Math.abs(y - tile / 2 - (s.y - p.tall / 2)) < p.tall / 2 + p.coinRadius) {
      s.coins |= 1 << i
      cues.push('coin')
    }
  })
  if (!s.saved && s.x >= l.flag.x && s.y <= l.flag.y) {
    s.saved = true
    cues.push('flag')
  }
  if (s.x >= l.goal.x && s.y <= l.goal.y && s.y > l.goal.y - p.gateHeight) return 'clear'
}

const initial = initialSnapshot(flow)
export type State = Body & { level: number, phase: typeof initial.value, dead: boolean }
interface Simulation {
  step(input: Input): void
  state(): State
  fork(): Simulation
  events(): Cue[]
  dispose(): void
}

export function createSim(level = 0, maps = levels, body = spawn(maps[level]!), phase = initial): Simulation {
  const cues: Cue[] = []
  function step(input: Input) {
    const l = maps[level]!
    const mode = phase.value
    if (input === 'pause') {
      phase = transition(flow, phase, { type: 'pause' }, {}).snapshot
    } else if (input === 'next' && mode !== 'playing' && mode !== 'paused') {
      if (mode === 'cleared' || mode === 'finished') level = (level + 1) % maps.length
      body = mode === 'dead' ? spawn(l, body.saved, body.coins) : spawn(maps[level]!)
      phase = transition(flow, phase, { type: 'play' }, {}).snapshot
      cues.push('start')
    } else if (mode === 'playing') {
      body = { ...body }
      const result = move(body, l, input, cues)
      if (result) {
        const type = result === 'clear' && level === maps.length - 1 ? 'finish' : result
        phase = transition(flow, phase, { type }, {}).snapshot
        cues.push(result === 'die' ? 'death' : 'clear')
      }
    }
  }
  return {
    step, state: () => ({ ...body, crushed: [...body.crushed], level, phase: phase.value, dead: phase.value === 'dead' }),
    fork: () => createSim(level, maps, body, phase),
    events: () => cues.splice(0), dispose() { cues.length = 0 },
  }
}
