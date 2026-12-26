import { expect, test } from 'vitest'
import { maths } from '../games/math.ts'
import { allowance, bets, createStore, parseSave } from './store.ts'

function memory() {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) } }
}

test('a round is booked at once and survives a reload', () => {
  const storage = memory()
  const store = createStore(storage)
  store.book('kiln', 0, 100, 250)
  const again = createStore(storage)
  expect(again.save.points).toBe(allowance + 150)
  expect(again.save.rounds.kiln).toBe(1)
  expect(again.save.past.kiln).toEqual([{ round: 0, bet: 100, pay: 250 }])
  expect(again.save.seed).toBe(store.save.seed)
})

test('two tabs share one save: a round is played once and no points are lost', () => {
  const storage = memory()
  const a = createStore(storage)
  a.set({ game: 'fox' })
  const b = createStore(storage)
  a.book('kiln', 0, 100, 250)
  a.book('kiln', 1, 100, 0)
  // b still has the numbers from before a played.
  expect(() => b.book('kiln', 0, 500, 250)).toThrow(RangeError)
  expect(b.save.rounds.kiln).toBe(2)
  b.book('kiln', 2, 20, 0)
  const again = createStore(storage)
  expect(again.save.points).toBe(allowance + 150 - 100 - 20)
  expect(again.save.past.kiln!.map(p => p.round)).toEqual([2, 1, 0])
  // Changing the bet or the game in one tab does not undo the other.
  a.set({ bet: 40 })
  expect(createStore(storage).save).toMatchObject({ points: again.save.points, bet: 40, rounds: { kiln: 3 } })
  a.refill()
  expect(a.save.points).toBe(again.save.points)
})

test('a seed from the address saves nothing', () => {
  const storage = memory()
  const own = createStore(storage)
  own.book('kiln', 0, 100, 0)
  const look = createStore(storage, '2a'.padStart(64, '0'))
  look.book('kiln', 0, 100, 250)
  look.set({ bet: 20 })
  expect(createStore(storage).save).toEqual(own.save)
})

test('the seed in play cannot be looked at, a spent one can', () => {
  const storage = memory()
  const own = createStore(storage)
  own.book('kiln', 0, 100, 250)
  const seed = own.save.seed
  const early = createStore(storage, seed)
  expect(early.refused).toBe(true)
  // It is the saved game, so the next round is spent, not seen.
  early.book('kiln', 1, 100, 0)
  own.renew()
  expect(own.save).toMatchObject({ spent: seed, rounds: {}, points: allowance + 50 })
  expect(own.save.seed).not.toBe(seed)
  own.book('kiln', 0, 100, 0)
  own.renew()
  const again = createStore(storage)
  expect(again.save).toEqual(own.save)
  expect(again.save.past.kiln!.map(p => [p.seed, p.round])).toEqual([[own.save.spent, 0], [seed, 1], [seed, 0]])
  expect(createStore(storage, seed).refused).toBe(false)
})

test('bad saves and short balances are refused', () => {
  expect(parseSave('{"points":-1}')).toBeNull()
  expect(parseSave('nonsense')).toBeNull()
  expect(parseSave('null')).toBeNull()
  const store = createStore(null)
  store.save.points = 10
  expect(() => store.book('kiln', 0, 20, 0)).toThrow(RangeError)
})

test('every pay is a whole number of points at every bet', () => {
  const { orchard, kiln, fox } = maths
  const pays = [...orchard.pays.flat(), ...kiln.pays.flat(), ...fox.pays.flat(), ...kiln.hold.values.map(v => v[0]), kiln.hold.full, orchard.cap, fox.cap]
  for (const bet of bets) for (const pay of pays) expect(Number.isInteger(pay * bet / 100)).toBe(true)
})
