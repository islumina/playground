// A table of virtual points: stakes, a balance and one round at a time. The games add their rules.
import { assign, createRuntime, setup } from 'aifsmjs'
import type { Sim } from '../core/replay'
import { createRng } from '../core/rng'

/** Balances and payouts are whole hundredths of a point, and a multiplier of 1.00 is 100. Nothing is ever rounded. */
export const unit = 100
export const stakes = [1, 5, 10, 25, 50, 100, 250, 500] as const
export const bankroll = 1000 * unit

/** Equally likely whole numbers from 0 to n - 1. Values past the last full block are drawn again. */
export type Draw = (n: number) => number
export function drawer(next: () => number): Draw {
  return n => {
    const limit = 2 ** 32 - 2 ** 32 % n
    let u = next()
    while (u >= limit) u = next()
    return u % n
  }
}

/**
 * A multiplier in hundredths that reaches m with the exact chance floor(99 * 2^32 / m) / 2^32,
 * so stopping at any m returns at most 99%. Two rounds in a hundred end at 1.00, below every m that pays.
 */
export const top = 1000 * unit
export const reach = (draw: Draw) => Math.min(top, Math.max(unit, Math.floor(99 * 2 ** 32 / (draw(2 ** 32) + 1))))

export interface Rules<Bet, Round, Move> {
  id: string
  valid(bet: Bet): boolean
  start(bet: Bet, draw: Draw): Round
  /** The round after a move, or null to refuse it. */
  move(round: Round, move: Move, draw: Draw): Round | null
  /** What the round pays per unit staked in hundredths, or null while it goes on. */
  paid(round: Round): number | null
}
export type Input<Bet, Move> = { type: 'play', stake: number, bet: Bet } | { type: 'refill' } | Move
export type Cue = 'play' | 'move' | 'win' | 'lose' | 'broke' | 'refill'
interface Context<Round> { balance: number, round: number, rng: number, stake: number, last: Round | null, payout: number }
export interface State<Round> extends Context<Round> { phase: 'ready' | 'playing' | 'broke' }

export function createTable<Bet, Round, Move extends { type: string }>(rules: Rules<Bet, Round, Move>, seed: number):
  Omit<Sim<Input<Bet, Move>, Cue>, 'state'> & { state(): State<Round> } {
  type Event = { type: 'start' | 'move' | 'end' | 'bust', next: Partial<Context<Round>> } | { type: 'refill' }
  const machine = setup<Context<Round>, Event>().defineMachine({
    id: rules.id,
    initial: 'ready',
    context: { balance: bankroll, round: 0, rng: seed >>> 0, stake: 0, last: null, payout: 0 },
    states: {
      ready: { on: { start: { target: 'playing', actions: ['take'] } } },
      playing: { on: { move: { target: 'playing', actions: ['take'] }, end: { target: 'ready', actions: ['take'] }, bust: { target: 'broke', actions: ['take'] } } },
      broke: { on: { refill: { target: 'ready', actions: ['refill'] } } },
    },
  })
  const runtime = createRuntime(machine, { actions: {
    take: assign<Context<Round>, Event>(({ event }) => 'next' in event ? event.next : {}),
    refill: assign<Context<Round>, Event>(() => ({ balance: bankroll })),
  } })
  const state = () => {
    const { value, context } = runtime.getSnapshot()
    return { phase: value, ...context } as State<Round>
  }
  let cues: Cue[] = []
  return {
    step(input) {
      cues = []
      const { phase, balance, round, rng: from, last, stake } = state()
      const rng = createRng(from), draw = drawer(() => rng.next() * 2 ** 32)
      if (input.type === 'refill') {
        if (phase !== 'broke') return
        runtime.send({ type: 'refill' })
        cues = ['refill']
      } else if (input.type === 'play') {
        const { stake, bet } = input as { stake: number, bet: Bet }
        if (phase !== 'ready' || !(stakes as readonly number[]).includes(stake) || stake * unit > balance || !rules.valid(bet)) return
        const last = rules.start(bet, draw)
        runtime.send({ type: 'start', next: { balance: balance - stake * unit, round: round + 1, stake, last, payout: 0, rng: rng.state } })
        cues = ['play']
      } else {
        const next = phase === 'playing' && last ? rules.move(last, input as Move, draw) : null
        if (!next) return
        const paid = rules.paid(next)
        if (paid === null) {
          runtime.send({ type: 'move', next: { last: next, rng: rng.state } })
          cues = ['move']
          return
        }
        const payout = stake * paid, broke = balance + payout < stakes[0] * unit
        runtime.send({ type: broke ? 'bust' : 'end', next: { last: next, rng: rng.state, payout, balance: balance + payout } })
        cues = [broke ? 'broke' : payout ? 'win' : 'lose']
      }
    },
    state,
    events: () => cues,
    dispose: runtime.dispose,
  }
}
