import { expect, test } from 'vitest'
import { createRng } from '../../../src/core/rng'
import { drawer, unit } from '../../../src/table/table'
import { flies, hits, most, pads, pays, rules } from '../rules'

const choose = (n: number, k: number): bigint => k < 0 || k > n ? 0n : k === 0 ? 1n : choose(n - 1, k - 1) * BigInt(n) / BigInt(k)
/** Ways to light exactly `lit` of the chosen pads. */
const ways = (picked: number, lit: number) => choose(picked, lit) * choose(pads - picked, flies - lit)
const total = choose(pads, flies)

test('every row returns 98.8% to 99%, counted over all 847,660,528 ways to settle', () => {
  expect(total).toBe(847660528n)
  expect(pays).toHaveLength(most + 1)
  for (let n = 1; n <= most; n++) {
    const row = pays[n]!
    expect(row).toHaveLength(n + 1)
    const back = row.reduce((sum, pay, lit) => sum + ways(n, lit) * BigInt(pay), 0n)
    expect(back <= 99n * total, String(n)).toBe(true)
    expect(back * 10n >= 988n * total, String(n)).toBe(true)
    expect(row.filter(Boolean).every((pay, i, paid) => pay > unit && (!i || pay > paid[i - 1]!))).toBe(true)
  }
})

test('ten different pads light up, and simulation agrees with the count', () => {
  const N = 300_000, draw = drawer((rng => () => rng.next() * 2 ** 32)(createRng(11)))
  const seen = new Array<number>(pads).fill(0), found = Array.from({ length: most + 1 }, () => new Array<number>(most + 1).fill(0))
  for (let i = 0; i < N; i++) {
    const { lit } = rules.start({ picks: [0] }, draw)
    if (new Set(lit).size !== flies) throw Error('A pad was lit twice.')
    for (const pad of lit) seen[pad]!++
    for (let n = 1; n <= most; n++) found[n]![hits({ picks: Array.from({ length: n }, (_, pad) => pad * 5), lit, landed: true })]!++
  }
  for (const n of seen) expect(Math.abs(n / N - flies / pads)).toBeLessThan(.0035)
  console.table(pays.slice(1).map((row, i) => {
    const n = i + 1
    let exact = 0, variance = 0, mean = 0
    row.forEach((pay, lit) => {
      const p = Number(ways(n, lit)) / Number(total)
      exact += p * pay
      variance += p * pay * pay
      mean += found[n]![lit]! / N * pay
      if (p * N > 20) expect(Math.abs(found[n]![lit]! / N - p) / Math.sqrt(p * (1 - p) / N), `${lit} of ${n}`).toBeLessThan(4.2)
    })
    const error = Math.sqrt((variance - exact ** 2) / N)
    return { chosen: n, exact: exact.toFixed(3) + '%', simulated: mean.toFixed(2) + '%', error: '±' + (1.96 * error).toFixed(2) }
  }))
})

test('refuses none, too many, repeated and unknown pads', () => {
  for (const picks of [[], [1, 1], [40], [-1], [.5], [0, 1, 2, 3, 4, 5, 6, 7, 8]]) expect(rules.valid({ picks }), String(picks)).toBe(false)
  expect(rules.valid({ picks: [0, 39] })).toBe(true)
})
