import { assign, createRuntime, setup } from 'aifsmjs'
import { createRng } from '../../src/core/rng'
import type { Sim } from '../../src/core/replay'
import { bankroll, draw, pays, stakes, unit, valid, winners, wins, type Bet } from './rules'

export interface Roll extends Bet { result: number, pays: number, payout: number }
export type Input = { type: 'roll' } & Bet | { type: 'land' } | { type: 'refill' }
export type Cue = 'throw' | 'win' | 'lose' | 'broke' | 'refill'
interface Table { balance: number, round: number, rng: number, last: Roll | null }

const machine = setup<Table, Input>().defineMachine({
  id: 'dice',
  initial: 'ready',
  context: { balance: bankroll, round: 0, rng: 0, last: null },
  states: {
    ready: { on: { roll: { target: 'rolling', guard: 'covered', actions: ['throw'] } } },
    // The result is fixed when the dice leave the hand. Landing only pays it out.
    rolling: { on: { land: [
      { target: 'broke', guard: 'broke' },
      { target: 'ready', actions: ['settle'] },
    ] } },
    broke: { on: { refill: { target: 'ready', actions: ['refill'] } } },
  },
})

export interface State extends Table { phase: string }

export function createSim(seed: number): Omit<Sim<Input, Cue>, 'state'> & { state(): State } {
  const runtime = createRuntime({ ...machine, context: { ...machine.context, rng: seed >>> 0 } }, {
    guards: {
      covered: ({ context, event }) => event.type === 'roll' && valid(event) && event.stake * unit <= context.balance,
      broke: ({ context }) => context.balance + context.last!.payout < stakes[0] * unit,
    },
    actions: {
      throw: assign(({ context, event }) => {
        if (event.type !== 'roll') return {}
        const { side, line, stake } = event
        const rng = createRng(context.rng)
        const result = draw(() => rng.next() * 2 ** 32)
        const rate = pays(winners(side, line))
        const payout = wins(side, line, result) ? stake * rate : 0
        return {
          balance: context.balance - stake * unit, round: context.round + 1, rng: rng.state,
          last: { side, line, stake, result, pays: rate, payout },
        }
      }),
      settle: assign(({ context }) => ({ balance: context.balance + context.last!.payout })),
      refill: assign(() => ({ balance: bankroll })),
    },
  })
  let cues: Cue[] = []
  return {
    step(input) {
      const before = runtime.getSnapshot()
      const after = runtime.send(input)
      if (after === before) cues = []
      else if (input.type === 'roll') cues = ['throw']
      else if (input.type === 'refill') cues = ['refill']
      else cues = [after.context.last!.payout ? 'win' : after.value === 'broke' ? 'broke' : 'lose']
    },
    state() {
      const { value, context } = runtime.getSnapshot()
      return { phase: value, ...context }
    },
    events: () => cues,
    dispose: runtime.dispose,
  }
}
