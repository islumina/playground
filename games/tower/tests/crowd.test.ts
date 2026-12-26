import { expect, test, vi } from 'vitest'
import { createSim } from '../sim'

let elapsed = 0
vi.mock('aiquadtreejs', async importOriginal => {
  const api = await importOriginal<typeof import('aiquadtreejs')>()
  return {
    createQuadtree(options: Parameters<typeof api.createQuadtree>[0]) {
      const tree = api.createQuadtree(options)
      function timed<A extends unknown[], R>(fn: (...args: A) => R) {
        return (...args: A) => {
          const start = performance.now()
          const result = fn.apply(tree, args)
          elapsed += performance.now() - start
          return result
        }
      }
      return { clear: timed(tree.clear), insert: timed(tree.insert), retrieve: timed(tree.retrieve), dispose: () => tree.dispose() }
    }
  }
})

test('sustained crowd, inclusive quadtree API time', () => {
  const sim = createSim(true)
  const steps: number[] = [], tree: number[] = []
  for (let i = 0; i < 600; i++) {
    elapsed = 0
    const start = performance.now()
    sim.step('tick')
    steps.push(performance.now() - start)
    tree.push(elapsed)
    sim.events()
    const s = sim.state()
    expect(s.creeps.length).toBe(2000)
    expect(s.shots.length).toBe(500)
  }
  function stats(values: number[]) {
    values.sort((a, b) => a - b)
    return { median: (values[299]! + values[300]!) / 2, p99: values[593]!, total: values.reduce((a, b) => a + b) }
  }
  const a = stats(steps), b = stats(tree)
  console.log(process.version, '600 steps (ms)', a, 'quadtree (ms)', b, 'share %', 100 * b.total / a.total)
  expect(b.total).toBeGreaterThan(0)
  expect(a.p99).toBeLessThan(150)
  sim.dispose()
}, 60000)
