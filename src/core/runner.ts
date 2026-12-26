import { createLoop } from 'aiecsjs/loop'
import type { Sim } from './replay'

export function createRunner<I, E>(sim: Sim<I, E>, options: {
  fixed?: number
  tape?: I[]
  input(): I
  events(events: readonly E[]): void
  render(alpha: number): void
}) {
  let disposed = false
  function advance(input: I) {
    sim.step(input)
    options.tape?.push(input)
    options.events(sim.events())
  }
  let generation = 0
  function stop() { generation++; loop.stop() }
  const loop = createLoop({
    fixed: options.fixed ?? 1 / 60,
    onUpdate() {
      const start = generation
      const input = options.input()
      if (generation === start) advance(input)
    },
    onRender: options.render,
  })
  return {
    start() { if (!disposed) loop.start() },
    stop,
    step(inputs: readonly I[]) {
      if (disposed) return
      for (const input of inputs) {
        advance(input)
        if (disposed) return
      }
      options.render(1)
    },
    dispose() {
      if (disposed) return
      disposed = true
      stop()
      sim.dispose()
    },
  }
}
