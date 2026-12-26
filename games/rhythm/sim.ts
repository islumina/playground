import { createRuntime, setup } from 'aifsmjs'
import type { Difficulty, song } from './chart'

export type Hit = { songMs: number, lane: number, down: boolean }
export type Input = Difficulty | 'ready' | 'pause' | 'resume' | 'title' | Hit | { songMs: number }
type Grade = keyof typeof song.windows
const reset = { load: { target: 'loading' }, title: { target: 'title' } } as const
const flow = setup<{}, { type: keyof typeof reset | 'ready' | 'pause' | 'resume' | 'finish' | 'die' }>().defineMachine({
  id: 'rhythm', initial: 'title', context: {},
  states: {
    title: { on: reset },
    loading: { on: { ...reset, ready: { target: 'playing' } } },
    playing: { on: { ...reset, pause: { target: 'paused' }, finish: { target: 'results' }, die: { target: 'failed' } } },
    paused: { on: { ...reset, resume: { target: 'playing' } } },
    results: { on: reset }, failed: { on: reset },
  },
})

function initial(difficulty: Difficulty, keys: readonly string[]) {
  return {
    difficulty, songMs: 0, health: 100, score: 0, combo: 0, best: 0, perfect: 0, good: 0, miss: 0,
    last: '', lastMs: 0, lanes: keys.map(() => ({ index: 0, pressed: false, tail: false, holding: false })),
  }
}

export function createSim({ charts, duration, keys, windows }: typeof song, offset = 0) {
  const machine = createRuntime(flow, {})
  const phase = () => machine.getSnapshot().value
  const events: Grade[] = []
  let s = initial('easy', keys)
  const laneNotes = () => keys.map((_, i) => charts[s.difficulty].filter(n => n.lane === i))
  let notes = laneNotes()

  function judge(i: number, at: number, grade: Grade) {
    const lane = s.lanes[i]!
    lane.tail = !lane.tail && !!notes[i]![lane.index]!.hold
    lane.holding = lane.tail && grade !== 'miss'
    if (!lane.tail) lane.index++
    s[grade]++
    s.last = grade
    s.lastMs = at
    events.push(grade)
    s.score += { perfect: 1000, good: 600, miss: 0 }[grade]
    s.combo = grade === 'miss' ? 0 : s.combo + 1
    s.best = Math.max(s.best, s.combo)
    s.health = grade === 'miss' ? Math.max(0, s.health - 10) : Math.min(100, s.health + 2)
    if (!s.health) {
      s.songMs = at
      machine.send({ type: 'die' })
    }
  }
  function due(i: number) {
    const lane = s.lanes[i]!
    const n = notes[i]![lane.index]
    return n ? n.songMs + offset + (lane.tail ? n.hold : 0) : Infinity
  }
  function step(input: Input) {
    if (input === 'easy' || input === 'hard' || input === 'title') {
      s = initial(input === 'title' ? s.difficulty : input, keys)
      notes = laneNotes()
      machine.send({ type: input === 'title' ? 'title' : 'load' })
      return
    }
    if (typeof input === 'string') {
      machine.send({ type: input })
      return
    }
    if (phase() !== 'playing' || input.songMs < s.songMs) return
    const now = Math.min(input.songMs, duration)
    // Expire edges in musical order, including ties and the exact instant of failure.
    while (s.health) {
      let first = 0
      for (let i = 1; i < keys.length; i++) if (due(i) < due(first)) first = i
      const deadline = due(first) + windows.miss
      if (deadline >= now) break
      judge(first, deadline, 'miss')
    }
    if (!s.health) return
    s.songMs = now
    if ('lane' in input) {
      const { lane: i, down } = input
      const lane = s.lanes[i]!
      if (down !== lane.pressed) {
        const delta = Math.abs(now - due(i))
        if ((down && !lane.tail && delta <= windows.miss) || (!down && lane.holding)) {
          judge(i, now, delta <= windows.perfect ? 'perfect' : delta <= windows.good ? 'good' : 'miss')
        }
        lane.pressed = down
      }
    }
    if (now === duration && s.health) machine.send({ type: 'finish' })
  }
  function state() {
    const count = s.perfect + s.good + s.miss
    const accuracy = count ? s.score / (count * 10) : 0
    const rank = accuracy >= 97 ? 'S' : accuracy >= 90 ? 'A' : accuracy >= 80 ? 'B' : accuracy >= 70 ? 'C' : 'D'
    return { ...s, lanes: s.lanes.map(l => ({ ...l })), phase: phase(), accuracy, rank, offset }
  }
  return { step, state, events: () => events.splice(0), dispose: () => machine.dispose() }
}
export type State = ReturnType<ReturnType<typeof createSim>['state']>
