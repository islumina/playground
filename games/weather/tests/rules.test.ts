import { expect, test } from 'vitest'
import { createRng } from '../../../src/core/rng'
import { drawer } from '../../../src/table/table'
import { fields, kinds, rim, rules } from '../rules'

test('the rim has the promised fields, and every choice returns exactly 99%', () => {
  expect(rim).toHaveLength(fields)
  kinds.forEach(({ count, pays }, kind) => {
    expect(rim.filter(k => k === kind)).toHaveLength(count)
    const total = rim.reduce((sum, _, stop) => sum + rules.paid({ pick: kind, stop, landed: true })!, 0)
    expect(total).toBe(count * pays)
    expect(total / fields).toBe(99)
  })
})

test('no two neighbours are the same, and the rare ones stand alone', () => {
  rim.forEach((kind, i) => {
    const next = rim[(i + 1) % fields]!
    expect(kind).not.toBe(next)
    expect(kind >= 3 && next >= 3).toBe(false)
  })
})

test('every field is equally likely', () => {
  const N = 1_000_000, draw = drawer((rng => () => rng.next() * 2 ** 32)(createRng(3)))
  const seen = new Array<number>(fields).fill(0)
  for (let i = 0; i < N; i++) seen[rules.start({ pick: 0 }, draw).stop]!++
  expect(seen.reduce((sum, n) => sum + (n - N / fields) ** 2 / (N / fields), 0)).toBeLessThan(72.1) // chi-square, 39 df, 0.1%
  console.table(kinds.map(({ id, count, pays }, pick) => {
    const share = seen.filter((_, stop) => rim[stop] === pick).reduce((a, b) => a + b, 0) / N, p = count / fields
    const z = (share - p) / Math.sqrt(p * (1 - p) / N)
    expect(Math.abs(z), id).toBeLessThan(3.9)
    return { id, exact: '99%', simulated: (share * pays).toFixed(3) + '%', z: z.toFixed(2) }
  }))
})

test('a choice off the list is refused', () => {
  for (const pick of [-1, 5, .5, NaN]) expect(rules.valid({ pick })).toBe(false)
})
