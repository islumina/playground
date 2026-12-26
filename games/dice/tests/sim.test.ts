import { expect, test } from 'vitest'
import { record, replay } from '../../../src/core/replay'
import { bankroll, pays, unit, wins } from '../rules'
import { createSim, type Input } from '../sim'

const bet = (line = 50, stake = 10, side: 'over' | 'under' = 'over'): Input => ({ type: 'roll', side, line, stake })
const land: Input = { type: 'land' }
const session = Array.from({ length: 200 }, (_, i) => [bet(2 + i * 7 % 97, i % 3 ? 10 : 25, i % 2 ? 'under' : 'over'), land]).flat()

test('stake leaves at the throw and the win arrives at the landing', () => {
  const sim = createSim(1)
  let balance = bankroll, won = 0
  for (let i = 0; i < 50; i++) {
    sim.step(bet())
    expect(sim.state()).toMatchObject({ phase: 'rolling', balance: balance -= 10 * unit, round: i + 1 })
    const { result, payout } = sim.state().last!
    expect(payout).toBe(wins('over', 50, result) ? 10 * pays(50) : 0)
    sim.step(land)
    expect(sim.events()).toEqual([payout ? 'win' : 'lose'])
    expect(sim.state().balance).toBe(balance += payout)
    won += Number(payout > 0)
  }
  expect(won).toBeGreaterThan(0)
  expect(won).toBeLessThan(50)
})

test('refuses a second throw, an early landing, an uncovered stake and a bad line', () => {
  const sim = createSim(3)
  const refused = (input: Input) => {
    const before = sim.state()
    sim.step(input)
    expect(sim.events()).toEqual([])
    expect(sim.state()).toEqual(before)
  }
  for (const input of [land, { type: 'refill' } as const, bet(1), bet(50, 3)]) refused(input)
  sim.step(bet())
  for (const input of [bet(), { type: 'refill' } as const]) refused(input)
})

test('losing everything ends the session until it is refilled', () => {
  const sim = createSim(7)
  for (let i = 0; i < 2000 && sim.state().phase !== 'broke'; i++) {
    const stake = [500, 250, 100, 50, 25, 10, 5, 1].find(s => s * unit <= sim.state().balance)!
    sim.step(bet(99, stake))
    sim.step(land)
  }
  expect(sim.state().phase).toBe('broke')
  expect(sim.events()).toEqual(['broke'])
  sim.step(bet())
  expect(sim.state().phase).toBe('broke')
  sim.step({ type: 'refill' })
  expect(sim.state()).toMatchObject({ phase: 'ready', balance: bankroll })
})

test('a seed and its inputs replay to the same hash, and a changed bet or seed does not', () => {
  const tape = record(createSim(42), session)
  expect(tape.hash).toBe('ec0c4b34')
  expect(replay(createSim(42), tape).hash).toBe(tape.hash)
  expect(replay(createSim(43), tape).hash).not.toBe(tape.hash)
  expect(replay(createSim(42), { inputs: [bet(51, 25), ...session.slice(1)] }).hash).not.toBe(tape.hash)
})
