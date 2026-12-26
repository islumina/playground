import { expect, test } from 'vitest'
import { record, replay } from '../../../src/core/replay'
import { createRng } from '../../../src/core/rng'
import { createTable, drawer, top, type Input } from '../../../src/table/table'
import { least, rules, type Bet, type Move, type Round } from '../rules'

const never = () => { throw Error('The kite draws once, at the start.') }
const fly = (snap: number, home = Infinity) => {
  let round: Round = { ...rules.start({}, () => 0), snap }
  while (round.end === null) round = rules.move(round, { type: round.height >= home ? 'home' : 'tick' }, never)!
  return round
}

test('the climb doubles about every six seconds and always ends', () => {
  const seconds = (height: number) => fly(top, height).ticks / 60
  expect(seconds(200)).toBeCloseTo(6, 0)
  expect(seconds(1000)).toBeCloseTo(20, 0)
  expect(seconds(top)).toBeLessThan(61)
  expect(fly(top)).toMatchObject({ end: 'home', height: top })
})

test('the line snaps by itself at its height, and the shown height never passes it', () => {
  for (const snap of [100, 101, 137, 200, 5000]) {
    let round: Round = { ...rules.start({}, () => 0), snap }
    while (round.end === null) {
      expect(round.height).toBeLessThanOrEqual(snap)
      round = rules.move(round, { type: 'tick' }, never)!
    }
    expect(round).toMatchObject({ end: 'snapped', height: snap })
    expect(rules.paid(round)).toBe(0)
  }
})

test('bringing it in pays the shown height, never below 1.01', () => {
  const start = rules.start({}, () => 0)
  expect(rules.move(start, { type: 'home' }, never)).toBeNull()
  expect(rules.paid(fly(500, least))).toBe(least)
  expect(rules.paid(fly(500, 250))).toBe(250)
})

test('return at every stopping height: 99% exactly, and simulated', () => {
  const N = 2_000_000, draw = drawer((rng => () => rng.next() * 2 ** 32)(createRng(42)))
  const snaps = Array.from({ length: N }, () => rules.start({}, draw).snap)
  const rows = [101, 110, 150, 200, 500, 2000, 10000].map(stop => {
    const p = Math.floor(99 * 2 ** 32 / stop) / 2 ** 32, exact = p * stop
    const seen = snaps.filter(snap => snap >= stop).length / N
    expect(exact).toBeLessThanOrEqual(99)
    expect(exact).toBeGreaterThan(98.9999)
    const z = (seen - p) / Math.sqrt(p * (1 - p) / N)
    expect(Math.abs(z), 'at ' + stop).toBeLessThan(3.9)
    return { stop: stop / 100, exact: exact.toFixed(4) + '%', simulated: (seen * stop).toFixed(3) + '%', z: z.toFixed(2) }
  })
  console.table(rows)
})

test('a seed and its inputs replay to the same hash', () => {
  const tape: Input<Bet, Move>[] = Array.from({ length: 12 }, (): Input<Bet, Move>[] =>
    [{ type: 'play', stake: 10, bet: {} }, ...Array.from({ length: 200 }, () => ({ type: 'tick' as const })), { type: 'home' }]).flat()
  const one = record(createTable(rules, 42), tape)
  expect(replay(createTable(rules, 42), one).hash).toBe(one.hash)
  expect(replay(createTable(rules, 43), one).hash).not.toBe(one.hash)
})
