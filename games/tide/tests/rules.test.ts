import { expect, test } from 'vitest'
import { createRng } from '../../../src/core/rng'
import { drawer, top } from '../../../src/table/table'
import { hits, marks, most, offer, price, rules, wins, type Round, type Side } from '../rules'

const all = Array.from({ length: marks }, (_, i) => i + 1), sides: Side[] = ['higher', 'lower']

test('every guess can win and can lose', () => {
  for (const card of all) for (const side of sides) {
    const n = all.filter(next => hits(card, side, next)).length
    expect(n).toBe(wins(card, side))
    expect(n).toBeGreaterThan(0)
    expect(n).toBeLessThan(marks)
  }
})

test('one guess from any mark returns 98% to 99%, never more', () => {
  for (const card of all) for (const side of sides) {
    const n = wins(card, side), back = n * price(1, n) / marks
    expect(back).toBeLessThanOrEqual(99)
    expect(back).toBeGreaterThan(98)
  }
})

test('any way of playing up to four guesses returns 98% to 99%, the cap included', () => {
  // The best and the worst expected payout from here on, in hundredths of the stake.
  function range(round: Round): [number, number] {
    const { cards, pays, end } = round, ways = pays ? [[pays, pays] as [number, number]] : []
    if (!end && cards.length < 5) for (const side of sides) if (offer(round, side)) {
      let low = 0, high = 0
      for (const next of all) {
        const after = rules.move(round, { type: 'guess', side }, () => next - 1)!
        if (after.end === 'missed') continue
        const [a, b] = range(after)
        low += a / marks
        high += b / marks
      }
      ways.push([low, high])
    }
    return [Math.min(...ways.map(([low]) => low)), Math.max(...ways.map(([, high]) => high))]
  }
  let worst = Infinity, best = 0
  for (const card of all) {
    const [low, high] = range(rules.start({}, () => card - 1))
    worst = Math.min(worst, low)
    best = Math.max(best, high)
  }
  console.log(`up to four guesses return ${worst.toFixed(4)}% to ${best.toFixed(4)}%`)
  expect(best).toBeLessThanOrEqual(99)
  expect(worst).toBeGreaterThan(98)
})

test('refuses to keep nothing, and stops by itself at the last guess or the top', () => {
  const draw = () => 6
  const start = rules.start({}, draw)
  expect(rules.move(start, { type: 'keep' }, draw)).toBeNull()
  let round: Round = start
  while (round.end === null) round = rules.move(round, { type: 'guess', side: 'higher' }, draw)!
  expect(round.end).toBe('kept')
  expect(round.cards.length - 1).toBeLessThanOrEqual(most)
  expect(round.pays).toBeLessThanOrEqual(top)
  // Three long shots in a row would pass the top, so the third is not offered.
  const ones: Round = { cards: [1, 1, 1], ways: 1, pays: price(2, 1), end: null }
  expect(price(3, 1)).toBeGreaterThan(top)
  expect(offer(ones, 'lower')).toBeNull()
  expect(rules.move(ones, { type: 'guess', side: 'lower' }, draw)).toBeNull()
  expect(offer(ones, 'higher')).toBe(price(3, 12))
  expect(99 * marks ** most).toBeLessThan(Number.MAX_SAFE_INTEGER)
})

test('simulated: three ways to play all return about 99%', () => {
  const N = 400_000
  const plans: Record<string, (round: Round) => Side | null> = {
    'safest side, one guess': r => r.cards.length > 1 ? null : wins(r.cards.at(-1)!, 'higher') >= 7 ? 'higher' : 'lower',
    'safest side, four guesses': r => r.cards.length > 4 ? null : wins(r.cards.at(-1)!, 'higher') >= 7 ? 'higher' : 'lower',
    'long shot, one guess': r => r.cards.length > 1 ? null : wins(r.cards.at(-1)!, 'higher') < 7 ? 'higher' : 'lower',
  }
  console.table(Object.entries(plans).map(([plan, choose], seed) => {
    const draw = drawer((rng => () => rng.next() * 2 ** 32)(createRng(seed + 1)))
    let sum = 0, squares = 0
    for (let i = 0; i < N; i++) {
      let round = rules.start({}, draw)
      while (round.end === null) {
        const side = choose(round)
        round = rules.move(round, side ? { type: 'guess', side } : { type: 'keep' }, draw)!
      }
      const paid = rules.paid(round)!
      sum += paid
      squares += paid * paid
    }
    const mean = sum / N, error = Math.sqrt((squares / N - mean ** 2) / N)
    expect(mean).toBeLessThan(99 + 3.9 * error)
    expect(mean).toBeGreaterThan(97.8 - 3.9 * error)
    return { plan, simulated: mean.toFixed(3) + '%', error: '±' + (1.96 * error).toFixed(3) }
  }))
})
