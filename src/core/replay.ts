import { canonical, hash } from './hash'

export interface Sim<Input, Event = unknown> {
  step(input: Input): void
  state(): unknown
  events(): readonly Event[]
  dispose(): void
}

export function record<I, E>(sim: Sim<I, E>, inputs: readonly I[]) {
  const log: E[] = []
  const tape: I[] = JSON.parse(canonical(inputs, true))
  for (const input of structuredClone(tape)) {
    sim.step(input)
    log.push(...structuredClone(sim.events()))
  }
  return { inputs: tape, steps: tape.length, hash: hash(sim.state()), events: log }
}

export function replay<I, E>(sim: Sim<I, E>, tape: { inputs: readonly I[] }) {
  return record(sim, tape.inputs)
}
