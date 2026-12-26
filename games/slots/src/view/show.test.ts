import { expect, test } from 'vitest'
import { createPlayer, playRound } from '../core/engine.ts'
import type { GameMath, Round, Step } from '../core/types.ts'
import { maths } from '../games/math.ts'
import type { Board } from './board.ts'
import type { Clock } from './clock.ts'
import { createShow } from './show.ts'
import type { Scenery, Theme } from './theme.ts'

const seed = '2a'.padStart(64, '0')

/** Plays a round with no pictures and no waiting, and writes down what the page is told. */
async function watch(math: GameMath, round: Round) {
  const log: [string, unknown][] = []
  const now = () => Promise.resolve()
  const board = {
    token: () => null, position: () => ({ x: 0, y: 0, scale: 1 }), bright() {}, light() {}, relabel: (cell: number, text: string) => { log.push(['label', [cell, text]]) },
    reel: now, fall: now, slide: now, leave: now, fade: now, hop: now, pulse: now,
  }
  const clock = { speed: 1, wait: now, tween: async (_: number, run: (t: number) => void) => run(1) }
  const show = createShow({
    math, theme: { motion: 'fall', token: { size: 1 } } as unknown as Theme, board: board as unknown as Board, clock: clock as unknown as Clock,
    scenery: { mood() {}, update() {}, row: (row: number, on: boolean) => { log.push(['row', [row, on]]) } } as Scenery,
    walker: null, amount: String, emit: (type, payload) => { if (type !== 'sound' && type !== 'burst') log.push([type, payload]) },
  })
  await show(round)
  return log
}
const told = (log: [string, unknown][], name: string) => log.filter(([type]) => type === name).map(([, value]) => value)

test('no multiplier stays beside the total when a round is over', async () => {
  for (const math of Object.values(maths)) for (let round = 0; round < 200; round++) {
    const log = await watch(math, playRound(math, seed, round))
    expect(told(log, 'multiplier').at(-1)).toBe(1)
  }
})

test('a paid orchard spin only shows multipliers that a win used', async () => {
  const math = maths.orchard
  for (let round = 0; round < 200; round++) {
    const result = playRound(math, seed, round)
    if (result.steps.some(step => step.type === 'free')) continue
    const used = result.steps.flatMap(step => (step.type === 'spin' || step.type === 'tumble') && step.pay ? [step.multiplier] : [])
    const shown = told(await watch(math, result), 'multiplier') as number[]
    expect(Math.max(...shown)).toBe(Math.max(1, ...used))
  }
})

test('the count ends on the pay without a jump', async () => {
  for (const math of Object.values(maths)) for (let round = 0; round < 200; round++) {
    const result = playRound(math, seed, round)
    const won = told(await watch(math, result), 'won')
    expect(won.at(-1)).toBe(result.pay)
    expect(won.at(-2) ?? 0).toBe(result.pay)
  }
})

test('a kiln that is full from the start doubles every shelf', async () => {
  const math = maths.kiln
  const draws = [35, 14, 7, 13, 45]
  const steps: Step[] = []
  const result = createPlayer(math)({ u32: () => 0, below: () => draws.shift() ?? 0 }, steps)
  expect(result.pay).toBe(15 * 50 * 2 + math.hold.full)
  const log = await watch(math, { steps, ...result })
  expect(told(log, 'won').at(-2)).toBe(result.pay)
  expect(told(log, 'row').slice(0, 3)).toEqual([[0, true], [1, true], [2, true]])
  expect(told(log, 'label')).toHaveLength(15)
})
