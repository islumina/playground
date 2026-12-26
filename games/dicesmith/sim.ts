import { assign, createRuntime, setup } from 'aifsmjs'
import { createRng } from '../../src/core/rng'
import type { Sim } from '../../src/core/replay'
import { advise, fair, hands, modes, puzzle, swap, type Mode } from './rules'

export interface Bench {
  seed: number
  mode: Mode
  round: number
  owners: number[]
  par: number
  /** Swaps made, oldest first. */
  trail: [number, number][]
  hints: number
  hint: [number, number] | null
  /** Numbers on top after the last throw, one per die. */
  thrown: number[]
  throws: number
}
export type Input =
  | { type: 'swap', a: number, b: number }
  | { type: 'undo' }
  | { type: 'hint' }
  | { type: 'throw' }
  | { type: 'next' }
  | { type: 'mode', mode: Mode }
export type Cue = 'swap' | 'undo' | 'hint' | 'throw' | 'fair' | 'next' | 'mode'

function set(seed: number, mode: Mode, round: number): Bench {
  const { owners, par } = puzzle(seed, mode, round)
  return { seed: seed >>> 0, mode, round, owners: [...owners], par, trail: [], hints: 0, hint: null, thrown: [], throws: 0 }
}
const apart = (b: Bench, x: number, y: number) => Number.isInteger(x) && Number.isInteger(y) && b.owners[x - 1] !== undefined && b.owners[y - 1] !== undefined && b.owners[x - 1] !== b.owners[y - 1]

const always = {
  throw: { target: 'numbering', actions: ['throw'] },
  mode: { target: 'numbering', guard: 'mode', actions: ['mode'] },
} as const
const machine = setup<Bench, Input>().defineMachine({
  id: 'dicesmith',
  initial: 'numbering',
  context: set(0, 0, 0),
  states: {
    numbering: { on: {
      ...always,
      swap: [{ target: 'fair', guard: 'solves', actions: ['swap'] }, { target: 'numbering', guard: 'apart', actions: ['swap'] }],
      undo: { target: 'numbering', guard: 'moved', actions: ['undo'] },
      hint: { target: 'numbering', guard: 'unhinted', actions: ['hint'] },
    } },
    fair: { on: { ...always, throw: { target: 'fair', actions: ['throw'] }, next: { target: 'numbering', actions: ['next'] } } },
  },
})

export interface State extends Bench { phase: string }

export function createSim(seed: number, mode: Mode = 0): Omit<Sim<Input, Cue>, 'state'> & { state(): State } {
  const runtime = createRuntime({ ...machine, context: set(seed, mode, 0) }, {
    guards: {
      apart: ({ context, event }) => event.type === 'swap' && apart(context, event.a, event.b),
      solves: ({ context, event }) => event.type === 'swap' && apart(context, event.a, event.b) && fair(swap(context.owners, event.a, event.b), context.mode),
      moved: ({ context }) => context.trail.length > 0,
      unhinted: ({ context }) => !context.hint,
      mode: ({ context, event }) => event.type === 'mode' && event.mode !== context.mode && Object.hasOwn(modes, event.mode),
    },
    actions: {
      swap: assign(({ context, event }) => event.type !== 'swap' ? {} : {
        owners: [...swap(context.owners, event.a, event.b)], trail: [...context.trail, [event.a, event.b] as [number, number]], hint: null, thrown: [],
      }),
      undo: assign(({ context }) => {
        const [a, b] = context.trail.at(-1)!
        return { owners: [...swap(context.owners, a, b)], trail: context.trail.slice(0, -1), hint: null, thrown: [] }
      }),
      hint: assign(({ context }) => ({ hint: advise(context.owners, context.mode) ?? null, hints: context.hints + 1 })),
      throw: assign(({ context }) => {
        const rng = createRng(Math.imul(context.seed ^ (context.round + 1) * 0x9e3779b1, 0x85ebca6b) ^ Math.imul(context.throws + 1, 0xc2b2ae35))
        return { thrown: hands(context.owners, modes[context.mode].dice).map(hand => hand[Math.floor(rng.next() * hand.length)]!), throws: context.throws + 1 }
      }),
      next: assign(({ context }) => set(context.seed, context.mode, context.round + 1)),
      mode: assign(({ context, event }) => event.type === 'mode' ? set(context.seed, event.mode, 0) : {}),
    },
  })
  let cues: Cue[] = []
  return {
    step(input) {
      const before = runtime.getSnapshot(), after = runtime.send(input)
      cues = after === before ? [] : input.type === 'swap' && after.value === 'fair' ? ['fair'] : [input.type]
    },
    state() {
      const { value, context } = runtime.getSnapshot()
      return { phase: value, ...context }
    },
    events: () => cues,
    dispose: runtime.dispose,
  }
}
