import { expect, test } from 'vitest'
import { bankroll, createTable, drawer, reach, stakes, top, unit, type Rules } from './table'

type Round = { n: number, open: boolean }
/** One draw of 0 to 3. Landing on 0 pays 3.96. */
const rules: Rules<object, Round, { type: 'land' }> = {
  id: 'coin', valid: () => true,
  start: (_bet, draw) => ({ n: draw(4), open: true }),
  move: (round, move) => move.type === 'land' ? { ...round, open: false } : null,
  paid: ({ n, open }) => open ? null : n ? 0 : 396,
}
const play = (stake = 10) => ({ type: 'play' as const, stake, bet: {} })

test('the stake leaves at the start and the win arrives at the end', () => {
  const table = createTable(rules, 5)
  let balance = bankroll, won = 0
  for (let i = 0; i < 60; i++) {
    table.step(play())
    expect(table.state()).toMatchObject({ phase: 'playing', balance: balance -= 10 * unit, round: i + 1, payout: 0 })
    const payout = table.state().last!.n ? 0 : 3960
    table.step({ type: 'land' })
    expect(table.events()).toEqual([payout ? 'win' : 'lose'])
    expect(table.state()).toMatchObject({ phase: 'ready', balance: balance += payout, payout })
    won += Number(payout > 0)
  }
  expect(won).toBeGreaterThan(5)
  expect(won).toBeLessThan(30)
})

test('refuses a second round, an early landing, a bad stake and an uncovered stake', () => {
  const table = createTable(rules, 1)
  const refused = (input: Parameters<typeof table.step>[0]) => {
    const before = table.state()
    table.step(input)
    expect(table.events()).toEqual([])
    expect(table.state()).toEqual(before)
  }
  for (const input of [{ type: 'land' }, { type: 'refill' }, play(0), play(-5), play(7), play(NaN), play(2000)] as const) refused(input)
  table.step(play())
  for (const input of [play(), { type: 'refill' }] as const) refused(input)
})

test('an empty balance ends the session until it is refilled', () => {
  const table = createTable({ ...rules, paid: ({ open }) => open ? null : 0 }, 1)
  for (const stake of [500, 500]) { table.step(play(stake)); table.step({ type: 'land' }) }
  expect(table.events()).toEqual(['broke'])
  table.step(play(1))
  expect(table.state().phase).toBe('broke')
  table.step({ type: 'refill' })
  expect(table.state()).toMatchObject({ phase: 'ready', balance: bankroll })
})

test('draws reject the values that would favour low results', () => {
  const feed = [4294967295, 4294967280, 4294967279]
  expect(drawer(() => feed.shift()!)(40)).toBe(39)
  expect(feed).toEqual([])
  expect(drawer(() => 2 ** 32 - 1)(2 ** 32)).toBe(2 ** 32 - 1)
})

test('a multiplier reaches every height with a chance that returns at most 99%', () => {
  const at = (u: number) => reach(() => u)
  for (const m of [101, 102, 110, 150, 200, 333, 1000, 9999, 12345, top]) {
    const wins = Math.floor(99 * 2 ** 32 / m)          // the draws 0 to wins - 1
    expect(at(wins - 1), 'last win at ' + m).toBeGreaterThanOrEqual(m)
    expect(at(wins), 'first loss at ' + m).toBeLessThan(m)
    expect(wins * m).toBeLessThanOrEqual(99 * 2 ** 32)
    expect(99 * 2 ** 32 - wins * m).toBeLessThan(m)
  }
  // The share that ends at 1.00: everything that does not reach 1.01.
  expect(1 - Math.floor(99 * 2 ** 32 / 101) / 2 ** 32).toBeCloseTo(.0198, 4)
  expect(at(Math.floor(99 * 2 ** 32 / 101))).toBe(unit)
  expect(at(0)).toBe(top)
  expect(at(2 ** 32 - 1)).toBe(unit)
})

test('no payout can leave the exact whole numbers', () => {
  expect(stakes.at(-1)! * 1_000_000 * 1e6).toBeLessThan(Number.MAX_SAFE_INTEGER)
})
