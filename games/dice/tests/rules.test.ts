import { expect, test } from 'vitest'
import table from '../math/paytable.json'
import { createRng } from '../../../src/core/rng'
import { draw, lines, most, pays, rtp, ticks, unit, valid, winners, wins, type Side } from '../rules'

const sides: Side[] = ['over', 'under']

test('the paytable equals the exact fractions computed in math/exact.py', () => {
  expect(table.ticks).toBe(ticks)
  expect(table.rtp).toBe(rtp.num + '/' + rtp.den)
  expect(Object.keys(table.pays).map(Number)).toEqual(Array.from({ length: most }, (_, i) => i + 1))
  for (const [n, value] of Object.entries(table.pays)) expect(pays(Number(n)), n).toBe(value)
})

test('every line on both sides: counted winners, no RTP above target, loss under one hundredth of p', () => {
  let lowest = Infinity, highest = 0
  for (const side of sides) {
    for (let line = lines[side].min; line <= lines[side].max; line++) {
      const n = Array.from({ length: ticks }, (_, result) => wins(side, line, result)).filter(Boolean).length
      expect(n).toBe(winners(side, line))
      const returned = n * pays(n)              // in 1 / (ticks * unit)
      const target = rtp.num * ticks * unit / rtp.den
      expect(returned).toBeLessThanOrEqual(target)
      expect(target - returned).toBeLessThan(n) // floor loses under 1 / unit per win
      expect(pays(n)).toBeGreaterThan(unit)
      lowest = Math.min(lowest, returned)
      highest = Math.max(highest, returned)
    }
  }
  expect([lowest, highest]).toEqual([9828, 9900])
})

test('limits refuse anything off the table', () => {
  expect(lines).toEqual({ over: { min: 2, max: 99 }, under: { min: 1, max: 98 } })
  expect(valid({ side: 'over', line: 50, stake: 10 })).toBe(true)
  for (const bad of [{ line: 1 }, { line: 100 }, { line: 50.5 }, { line: NaN }, { stake: 0 }, { stake: 7 }, { stake: -10 }, { side: 'toString' }]) {
    expect(valid({ side: 'over', line: 50, stake: 10, ...bad } as never), JSON.stringify(bad)).toBe(false)
  }
})

test('the draw rejects the 96 values that would favour low results', () => {
  const feed = [4294967295, 4294967200, 4294967199]
  expect(draw(() => feed.shift()!)).toBe(99)
  expect(feed).toEqual([])
  expect(draw(() => 0)).toBe(0)
})

test('simulation agrees with the exact numbers', () => {
  const N = 4_000_000
  const rng = createRng(42)
  const seen = new Array<number>(ticks).fill(0)
  for (let i = 0; i < N; i++) seen[draw(() => rng.next() * 2 ** 32)]!++
  const chi = seen.reduce((sum, n) => sum + (n - N / ticks) ** 2 / (N / ticks), 0)
  expect(chi).toBeLessThan(148.2)               // chi-square, 99 df, 0.1%
  const rows = [1, 10, 49, 50, 78, 98].map(n => {
    const p = n / ticks, pay = pays(n) / unit
    const hits = seen.slice(ticks - n).reduce((a, b) => a + b, 0)
    const half = 1.96 * pay * Math.sqrt(p * (1 - p) / N)
    const z = (hits / N - p) / Math.sqrt(p * (1 - p) / N)
    expect(Math.abs(z), 'n=' + n).toBeLessThan(3.9)
    return { chance: n + '%', pays: pay.toFixed(2), exact: (p * pay * 100).toFixed(4) + '%', simulated: (hits / N * pay * 100).toFixed(4) + '%', ci95: '±' + (half * 100).toFixed(4), z: z.toFixed(2) }
  })
  console.log('seed 42, ' + N + ' draws, chi-square ' + chi.toFixed(1) + ' (99 df)')
  console.table(rows)
})
