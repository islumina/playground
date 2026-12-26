import { expect, test } from 'vitest'
import { record } from '../../../src/core/replay'
import packed from '../math/fair.json'
import { advise, distance, duel, fair, finishes, gauges, hands, modes, nearest, orders, pars, puzzle, solutions, swap, type Mode, type Owners } from '../rules'
import { createSim, type Input } from '../sim'

const every = [0, 1, 2] as const satisfies Mode[]
/** Counts by throwing every combination, the slow and obvious way. */
function throwAll(owners: Owners) {
  const [a, b, c] = hands(owners, 3), wins = [0, 0, 0], finish = orders.map(() => 0)
  for (const x of a!) for (const y of b!) for (const z of c!) {
    if (x > y) wins[0]!++; if (y > z) wins[1]!++; if (z > x) wins[2]!++
    const order = [[x, 0], [y, 1], [z, 2]].sort((p, q) => q[0]! - p[0]!).map(p => p[1])
    finish[orders.findIndex(o => o.every((d, i) => d === order[i]))]!++
  }
  return { wins: wins.map(n => n / 6), finish }
}

test('the quick counts equal all 216 throws', () => {
  for (let seed = 0; seed < 60; seed++) {
    const { owners } = puzzle(seed, 2, 4), slow = throwAll(owners)
    expect(finishes(owners)).toEqual(slow.finish)
    expect([duel(owners, 0, 1), duel(owners, 1, 2), duel(owners, 2, 0)]).toEqual(slow.wins)
    expect(slow.finish.reduce((a, b) => a + b)).toBe(216)
  }
})

test('the stored lists: 17,153,136 numberings, 5,496 even for first place, 66 in every order', () => {
  expect(packed.numberings * 6).toBe(17_153_136)
  expect(packed.pairs * 6).toBe(14_526)
  expect([solutions(0).length, solutions(1).length, solutions(2).length]).toEqual([58, 5496, 66])
  for (const mode of every) {
    const list = solutions(mode)
    expect(new Set(list.map(o => o.join(''))).size).toBe(list.length)
    for (const o of list) {
      if (!fair(o, mode)) throw new Error('not fair: ' + o.join(''))
      expect(hands(o, modes[mode].dice).every(h => h.length === 6)).toBe(true)
    }
  }
  for (const o of solutions(2)) expect(fair(o, 1)).toBe(true)
})

test('fair means that nobody goes first more often, in every mode', () => {
  // Even in pairs, yet the third die goes first in half of all throws.
  const lean = [...'222111000000111222'].map(Number)
  expect([duel(lean, 0, 1), duel(lean, 1, 2), duel(lean, 2, 0)]).toEqual([18, 18, 18])
  expect(gauges(lean, 1).map(g => g.count)).toEqual([54, 54, 108])
  for (const mode of [1, 2] as const) expect(fair(lean, mode)).toBe(false)
  for (const o of solutions(1).filter((_, i) => i % 40 === 0)) {
    const { finish } = throwAll(o)
    expect([0, 2, 4].map(i => finish[i]! + finish[i + 1]!)).toEqual([72, 72, 72])
  }
})

test('choosing the mode that is already on changes nothing', () => {
  const sim = createSim(3, 1)
  sim.step({ type: 'hint' }); sim.step({ type: 'swap', a: sim.state().hint![0], b: sim.state().hint![1] }); sim.step({ type: 'next' }); sim.step({ type: 'throw' })
  const before = sim.state()
  expect(before).toMatchObject({ round: 1, throws: 1 })
  sim.step({ type: 'mode', mode: 1 })
  expect(sim.events()).toEqual([])
  expect(sim.state()).toEqual(before)
  sim.step({ type: 'mode', mode: 2 })
  expect(sim.state()).toMatchObject({ mode: 2, round: 0 })
})

test('distance is the real minimum number of swaps', () => {
  // Breadth first over all swaps, two deep, from a few starts.
  for (const seed of [1, 2]) {
    const from = puzzle(seed, 2, 0).owners, seen = new Map([[from.join(''), 0]])
    let edge = [from]
    for (let depth = 1; depth <= 2; depth++) {
      const next: Owners[] = []
      for (const o of edge) for (let a = 1; a <= 18; a++) for (let b = a + 1; b <= 18; b++) {
        if (o[a - 1] === o[b - 1]) continue
        const to = swap(o, a, b), key = to.join('')
        if (!seen.has(key)) { seen.set(key, depth); next.push(to) }
      }
      edge = next
    }
    for (const [key, depth] of seen) if (distance(from, [...key].map(Number)) !== depth) throw new Error(key)
  }
})

test('puzzles need exactly par swaps and the hints lead there', () => {
  for (const mode of every) for (let seed = 0; seed < 12; seed++) for (let round = 0; round < pars[mode].length; round++) {
    const { owners, par } = puzzle(seed, mode, round)
    expect(par).toBe(pars[mode][round])
    expect(nearest(owners, mode).swaps).toBe(par)
    let now: Owners = owners
    for (let i = 0; i < par; i++) {
      expect(fair(now, mode)).toBe(false)
      now = swap(now, ...advise(now, mode)!)
    }
    expect(fair(now, mode)).toBe(true)
  }
})

test('swap, undo, solve, next', () => {
  const sim = createSim(5, 2), start = sim.state().owners
  const [a, b] = advise(start, 2)!, other = start.findIndex((d, i) => d !== start[a - 1] && i + 1 !== b) + 1
  sim.step({ type: 'swap', a, b: other })
  expect(sim.state().trail).toEqual([[a, other]])
  sim.step({ type: 'undo' })
  expect(sim.state()).toMatchObject({ owners: start, trail: [], phase: 'numbering' })
  sim.step({ type: 'swap', a, b })
  expect(sim.events()).toEqual(['fair'])
  expect(gauges(sim.state().owners, 2).map(g => g.count)).toEqual(Array(6).fill(36))
  sim.step({ type: 'swap', a, b })
  expect(sim.events()).toEqual([])
  sim.step({ type: 'next' })
  expect(sim.state()).toMatchObject({ phase: 'numbering', round: 1, par: 2, trail: [] })
})

test('throws show one face of each die and even out on a fair set', () => {
  const sim = createSim(9, 2)
  sim.step({ type: 'swap', a: advise(sim.state().owners, 2)![0], b: advise(sim.state().owners, 2)![1] })
  const first = [0, 0, 0], n = 6000
  for (let i = 0; i < n; i++) {
    sim.step({ type: 'throw' })
    const { thrown, owners } = sim.state()
    thrown.forEach((face, die) => { if (owners[face - 1] !== die) throw new Error('face of another die') })
    first[thrown.indexOf(Math.max(...thrown))]!++
  }
  for (const wins of first) expect(Math.abs(wins - n / 3)).toBeLessThan(4 * Math.sqrt(n * 2 / 9))
})

test('refuses bad input and replays exactly', () => {
  const sim = createSim(1), same = sim.state().owners.flatMap((d, i) => d === 0 ? [i + 1] : [])
  for (const input of [{ type: 'undo' }, { type: 'next' }, { type: 'swap', a: same[0], b: same[1] }, { type: 'swap', a: 0, b: 5 }, { type: 'swap', a: 1, b: 13 }, { type: 'swap', a: 1.5, b: 2 }, { type: 'mode', mode: 3 }]) {
    sim.step(input as Input)
    expect(sim.events(), JSON.stringify(input)).toEqual([])
  }
  const inputs: Input[] = [{ type: 'throw' }, { type: 'mode', mode: 1 }, { type: 'hint' }, ...Array.from({ length: 20 }, (_, i): Input => ({ type: 'swap', a: 1 + i * 5 % 18, b: 1 + i * 11 % 18 })), { type: 'throw' }]
  const tape = record(createSim(42), inputs)
  expect(record(createSim(42), inputs)).toEqual(tape)
  expect(record(createSim(43), inputs).hash).not.toBe(tape.hash)
})
