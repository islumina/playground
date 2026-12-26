import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { createPlayer, playRound } from '../../src/core/engine.ts'
import { linePay } from '../../src/core/hold.ts'
import { createRng, seedFromHex, type Rng } from '../../src/core/rng.ts'
import type { GameMath, HoldMath, Step, TumbleMath, WalkMath } from '../../src/core/types.ts'
import { maths, type GameName } from '../../src/games/math.ts'
import { bits, holdEnds, solveHold } from '../hold.ts'
import { capBound, runTumbles, solveTumble } from '../tumble.ts'
import { solveWalk } from '../walk.ts'
import { walkTail } from '../walk-tail.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

const seed = '2a'.padStart(64, '0')
const names = Object.keys(maths) as GameName[]

function sample(math: GameMath, rounds: number) {
  const play = createPlayer(math)
  const rng = createRng(seedFromHex(seed), math.id)
  let sum = 0, square = 0, hits = 0
  for (let round = 0; round < rounds; round++) {
    rng.select(round)
    const pay = play(rng).pay / 100
    sum += pay
    square += pay * pay
    if (pay) hits++
  }
  const rtp = sum / rounds
  const hit = hits / rounds
  const error = Math.sqrt((square / rounds - rtp * rtp) / rounds)
  return { rtp, hit, off: (exact: number) => Math.abs(rtp - exact) / error, offHit: (exact: number) => Math.abs(hit - exact) / Math.sqrt(hit * (1 - hit) / rounds) }
}

describe('exact RTP is 99% to within one part in a million', () => {
  test('kiln', () => expect(Math.abs(solveHold(maths.kiln).rtp - 0.99)).toBeLessThan(1e-6))
  test('fox', () => expect(Math.abs(solveWalk(maths.fox).rtp - 0.99)).toBeLessThan(1e-6))
  test('orchard, from the stored run over all grids', () => {
    const tumbles = JSON.parse(read('../orchard-tumbles.json'))
    expect(Math.abs(solveTumble(maths.orchard, tumbles).rtp - 0.99)).toBeLessThan(1e-6)
    const all = tumbles.end.flat().reduce((a: number, b: number) => a + b, 0)
    expect(Math.abs(all - 1)).toBeLessThan(1e-12)
  })
})

describe('the engine agrees with the exact figures', () => {
  // Small versions with frequent features, so the parts that are easy to get wrong carry most of the pay.
  test('tumbles, scatters and retriggers', () => {
    const math: TumbleMath = {
      ...maths.orchard, rows: 2, tiers: [5, 6, 8], weights: [5, 4, 3, 2], ladder: [1, 2, 3], cap: 1e9,
      pays: [[20, 40, 100], [30, 60, 200], [50, 90, 400]], free: { need: 4, spins: 3, again: 3, more: 2, most: 7 },
    }
    const exact = solveTumble(math, runTumbles(math))
    const seen = sample(math, 200_000)
    expect(exact.free).toBeGreaterThan(exact.base * 0.2)
    expect(seen.off(exact.rtp)).toBeLessThan(3.5)
    expect(seen.offHit(exact.hit)).toBeLessThan(3.5)
  })

  test('hold and respin', () => {
    const math: HoldMath = { ...maths.kiln, hold: { ...maths.kiln.hold, need: 3, land: [1, 6], full: 20_000 }, cap: 1e9 }
    const exact = solveHold(math)
    const seen = sample(math, 200_000)
    expect(exact.full).toBeGreaterThan(0.5)
    expect(seen.off(exact.rtp)).toBeLessThan(3.5)
    expect(seen.offHit(exact.hit)).toBeLessThan(3.5)
  })

  test('walking wilds', () => {
    const exact = solveWalk(maths.fox)
    const seen = sample(maths.fox, 300_000)
    expect(seen.off(exact.rtp)).toBeLessThan(3.5)
    expect(seen.offHit(exact.hit)).toBeLessThan(3.5)
  })

  test('two solvers for the walk give the same RTP, and the cap costs nothing that shows', () => {
    const tail = walkTail(maths.fox)
    expect(tail.rtp).toBeCloseTo(solveWalk(maths.fox).rtp, 12)
    expect(tail.bound).toBeLessThan(1e-10)
  })
})

test('hold-round endings add up, and a slow count of a tiny grid agrees', () => {
  const math = { ...maths.kiln, columns: 2, rows: 1, hold: { ...maths.kiln.hold, need: 1, respins: 3, land: [1, 4] as const } }
  const ends = holdEnds(math, Float64Array.of(0, 1, 0, 0))
  expect(ends[1]).toBeCloseTo(0.75 ** 3, 14)
  expect(ends[3]).toBeCloseTo(1 - 0.75 ** 3, 14)
  expect(bits(0b10110)).toBe(3)
})

describe('the orchard cap', () => {
  /** Mean of exp(theta × pay), which the bound is built on, and its standard error. */
  function growth(math: TumbleMath, theta: number, rounds: number) {
    const play = createPlayer(math)
    const rng = createRng(seedFromHex(seed), math.id)
    let sum = 0, square = 0
    for (let round = 0; round < rounds; round++) {
      rng.select(round)
      const x = Math.exp(theta * play(rng).pay / 100)
      sum += x
      square += x * x
    }
    return { mean: sum / rounds, error: Math.sqrt((square / rounds - (sum / rounds) ** 2) / rounds) }
  }

  test('the bound rests on the right mean, on a small grid', () => {
    const math: TumbleMath = {
      ...maths.orchard, rows: 2, tiers: [5, 6, 8], weights: [5, 4, 3, 2], ladder: [1, 2, 3], cap: 1e9,
      pays: [[20, 40, 100], [30, 60, 200], [50, 90, 400]], free: { need: 4, spins: 3, again: 3, more: 2, most: 7 },
    }
    const theta = 0.03
    const { mean } = capBound(math, theta, math.ladder.map((_, level) => runTumbles(math, { theta, level }).end))
    const seen = growth(math, theta, 200_000)
    expect(mean).toBeGreaterThan(1.01)
    expect(Math.abs(seen.mean - mean) / seen.error).toBeLessThan(3.5)
  })

  test('it costs less than a millionth of a percent', () => {
    const { theta, ends } = JSON.parse(read('../orchard-tilt.json'))
    const { mean, bound } = capBound(maths.orchard, theta, ends)
    const seen = growth(maths.orchard, theta, 100_000)
    expect(Math.abs(seen.mean - mean) / seen.error).toBeLessThan(3.5)
    expect(bound).toBeLessThan(1e-8)
  })
})

test('the PAR sheets never state a bound below the real one', () => {
  const stated = (name: GameName) => Number(/below (\S+) of the bet/.exec(read(`../../par/${name}.md`))![1])
  const { theta, ends } = JSON.parse(read('../orchard-tilt.json'))
  for (const [name, bound] of [['orchard', capBound(maths.orchard, theta, ends).bound], ['fox', walkTail(maths.fox).bound]] as const) {
    expect(stated(name)).toBeGreaterThan(bound)
    expect(stated(name)).toBeLessThan(bound * 1.011)
  }
})

test('the kiln cannot reach its cap', () => {
  const { lines, pays, hold, cap, columns, rows } = maths.kiln
  const most = lines.length * Math.max(...pays.flat()) + columns * rows * Math.max(...hold.values.map(v => v[0])) * hold.shelf + hold.full
  expect(most).toBeLessThanOrEqual(cap)
})

test('line pays: wilds stand in, coins break a line, the better reading wins', () => {
  const math = maths.kiln
  const { wild: w, coin: c, pays } = math
  expect(linePay(math, [w, 2, w, 2, 0])).toEqual({ symbol: 2, count: 4, pay: pays[2]![4] })
  expect(linePay(math, [w, w, w, 0, 1])).toEqual({ symbol: w, count: 3, pay: pays[w]![3] })
  expect(linePay(math, [w, w, w, c, 1]).count).toBe(3)
  expect(linePay(math, [1, 1, c, 1, 1]).pay).toBe(0)
  expect(linePay(math, [w, w, w, w, w])).toEqual({ symbol: w, count: 5, pay: pays[w]![5] })
})

describe.each(names)('%s rounds', name => {
  const math = maths[name]
  const rounds = Array.from({ length: 3000 }, (_, round) => playRound(math, seed, round))

  test('the shown steps add up to the pay', () => {
    for (const { steps, pay } of rounds) {
      expect(steps.reduce((sum, step) => sum + ('pay' in step ? step.pay : 0), 0)).toBe(pay)
      for (const step of steps) {
        if (step.type !== 'spin' && step.type !== 'tumble') continue
        expect(step.wins.reduce((sum, win) => sum + win.pay, 0) * step.multiplier).toBe(step.pay)
      }
    }
  })

  test('replays exactly, with or without the picture steps', () => {
    const play = createPlayer(math)
    const rng = createRng(seedFromHex(seed), math.id)
    for (let round = 0; round < 500; round++) {
      expect(playRound(math, seed, round)).toEqual(rounds[round])
      rng.select(round)
      expect(play(rng).pay).toBe(rounds[round]!.pay)
    }
  })

  test('the feature shows up in the sample', () => {
    const feature: Record<GameName, (step: Step) => boolean> = {
      kiln: step => step.type === 'hold', orchard: step => step.type === 'free', fox: step => step.type === 'spin' && step.held > 0,
    }
    expect(rounds.some(round => round.steps.some(feature[name]))).toBe(true)
  })
})

/** Always gives the same answer, clipped to the range asked for. */
const always = (value: number): Rng => ({ u32: () => value, below: n => Math.min(value, n - 1) })

test('the cap stops the round and the shown steps still add up', () => {
  const tumble: TumbleMath = { ...maths.orchard, cap: 5000 }
  const steps: Step[] = []
  // Every cell is the first symbol, for ever: only the cap can end this.
  expect(createPlayer(tumble)(always(0), steps)).toEqual({ pay: 5000, capped: true })
  expect(steps.reduce((sum, step) => sum + ('pay' in step ? step.pay : 0), 0)).toBe(5000)
  const strip = [0, 0, 0, 0, 8, 0]
  const walk: WalkMath = { ...maths.fox, strips: [[0], strip, strip, strip, strip], cap: 3000 }
  expect(createPlayer(walk)(always(4))).toEqual({ pay: 3000, capped: true })
})

test('free spins never pass their limit', () => {
  const math: TumbleMath = { ...maths.orchard, weights: [1, 1, 1, 1, 1, 1, 1, 6] }
  for (let round = 0; round < 300; round++) {
    const { steps } = playRound(math, seed, round)
    expect(steps.filter(step => step.type === 'spin').length).toBeLessThanOrEqual(1 + math.free.most)
  }
})
