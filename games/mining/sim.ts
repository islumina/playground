import { assign, createRuntime, setup } from 'aifsmjs'
import type { Sim } from '../../src/core/replay'
import { days } from './rules'
import { begin, build, canBuild, canForge, canSell, dig, forge, sell, type Season } from './season'

export type Input =
  | { type: 'build', plot: number }
  | { type: 'sell' }
  | { type: 'forge' }
  | { type: 'dig' }
  | { type: 'dawn' }
  | { type: 'again', seed: number }
export type Cue = 'build' | 'sell' | 'up' | 'broke' | 'slipped' | 'dig' | 'dawn' | 'close' | 'again'

const machine = setup<Season, Input>().defineMachine({
  id: 'mining',
  initial: 'survey',
  context: begin(0),
  states: {
    // The season cannot start without the first rig, which is free.
    survey: { on: { build: { target: 'open', guard: 'build', actions: ['build'] } } },
    open: { on: {
      build: { target: 'open', guard: 'build', actions: ['build'] },
      sell: { target: 'open', guard: 'sell', actions: ['sell'] },
      forge: { target: 'open', guard: 'forge', actions: ['forge'] },
      dig: { target: 'digging', actions: ['dig'] },
    } },
    // The day is already settled here. Dawn only waits for the picture.
    digging: { on: { dawn: [{ target: 'closed', guard: 'over' }, { target: 'open' }] } },
    closed: { on: { again: { target: 'survey', actions: ['again'] } } },
  },
})

export interface State extends Season { phase: string }

export function createSim(seed: number): Omit<Sim<Input, Cue>, 'state'> & { state(): State } {
  const runtime = createRuntime({ ...machine, context: begin(seed) }, {
    guards: {
      build: ({ context, event }) => event.type === 'build' && canBuild(context, event.plot),
      sell: ({ context }) => canSell(context),
      forge: ({ context }) => canForge(context),
      over: ({ context }) => context.day === days,
    },
    actions: {
      build: assign(({ context, event }) => event.type === 'build' ? build(context, event.plot) : {}),
      sell: assign(({ context }) => sell(context)),
      forge: assign(({ context }) => forge(context)),
      dig: assign(({ context }) => dig(context)),
      again: assign(({ event }) => event.type === 'again' ? begin(event.seed) : {}),
    },
  })
  let cues: Cue[] = []
  return {
    step(input) {
      const before = runtime.getSnapshot(), after = runtime.send(input)
      if (after === before) cues = []
      else if (input.type === 'forge') cues = [after.context.attempt!]
      else if (input.type === 'dawn') cues = [after.value === 'closed' ? 'close' : 'dawn']
      else cues = [input.type]
    },
    state() {
      const { value, context } = runtime.getSnapshot()
      return { phase: value, ...context }
    },
    events: () => cues,
    dispose: runtime.dispose,
  }
}
