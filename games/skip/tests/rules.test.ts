import { expect, test } from 'vitest'
import { createRng } from '../../../src/core/rng'
import { drawer, top } from '../../../src/table/table'
import { chance, rules, targets } from '../rules'

test('only the listed distances can be chosen', () => {
  expect(targets.every((target, i) => target > 100 && target <= top && (!i || target > targets[i - 1]!))).toBe(true)
  for (const target of [100, 101, 0, -200, 1e9, NaN, 200.5]) expect(rules.valid({ target }), String(target)).toBe(false)
})

test('return at every distance: 99% exactly, and simulated', () => {
  const N = 2_000_000, draw = drawer((rng => () => rng.next() * 2 ** 32)(createRng(7)))
  const seen = targets.map(() => 0)
  for (let i = 0; i < N; i++) {
    const { reach } = rules.start({ target: 200 }, draw)
    targets.forEach((target, at) => { if (rules.paid({ target, reach, landed: true })) seen[at]!++ })
  }
  console.table(targets.map((target, i) => {
    const p = chance(target), exact = p * target, share = seen[i]! / N, z = (share - p) / Math.sqrt(p * (1 - p) / N)
    expect(exact).toBeLessThanOrEqual(99)
    expect(exact).toBeGreaterThan(98.9999)
    expect(Math.abs(z), 'at ' + target).toBeLessThan(3.9)
    return { target: target / 100, exact: exact.toFixed(4) + '%', simulated: (share * target).toFixed(3) + '%', z: z.toFixed(2) }
  }))
})
