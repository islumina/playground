import { t } from '../../src/ui/locale.ts'
import packed from './math/fair.json' with { type: 'json' }
import { createRng } from '../../src/core/rng.ts'

/** owner[i] is the die that carries the number i + 1. Every die has six faces and every number is used once. */
export type Owners = readonly number[]
export const faces = 6
export const modes = [
  { name: t('Two dice', '兩顆'), dice: 2 },
  { name: t('First place', '先手'), dice: 3 },
  { name: t('Every order', '全部順序'), dice: 3 },
] as const
export type Mode = 0 | 1 | 2
export const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]] as const

export const hands = (owners: Owners, dice: number) =>
  Array.from({ length: dice }, (_, die) => owners.flatMap((d, i) => d === die ? [i + 1] : []))

/** Of 36 throws of dice a and b, how many a wins. */
export function duel(owners: Owners, a: number, b: number) {
  let below = 0, wins = 0
  for (const d of owners) { if (d === b) below++; else if (d === a) wins += below }
  return wins
}
/** Of 216 throws, how many give each finishing order, highest first. */
export function finishes(owners: Owners) {
  return orders.map(([first, second, third]) => {
    let c = 0, bc = 0, abc = 0
    for (const d of owners) { if (d === third) c++; else if (d === second) bc += c; else if (d === first) abc += bc }
    return abc
  })
}
export interface Gauge { dice: readonly number[], count: number, fair: number }
/** Everything that has to be even in a mode. */
export function gauges(owners: Owners, mode: Mode): Gauge[] {
  if (mode === 2) { const n = finishes(owners); return orders.map((dice, i) => ({ dice, count: n[i]!, fair: 36 })) }
  if (mode === 1) { const n = finishes(owners); return [0, 1, 2].map(die => ({ dice: [die], count: n[die * 2]! + n[die * 2 + 1]!, fair: 72 })) }
  return [{ dice: [0, 1], count: duel(owners, 0, 1), fair: 18 }]
}
export const fair = (owners: Owners, mode: Mode) => gauges(owners, mode).every(g => g.count === g.fair)

const renames = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]] as const
const unpack = (n: number) => Array.from({ length: 18 }, (_, i) => Math.floor(n / 3 ** i) % 3)
const known: (Owners[] | undefined)[] = []
/** Every fair way to number the dice. For three dice the list comes from math/enumerate.ts, up to renaming the dice. */
export function solutions(mode: Mode): Owners[] {
  return known[mode] ??= mode
    ? (mode === 1 ? packed.firsts : packed.orders).flatMap(n => renames.map(to => unpack(n).map(d => to[d]!)))
    : Array.from({ length: 2 ** 12 }, (_, bits) => Array.from({ length: 12 }, (_, i) => bits >> i & 1))
      .filter(owners => owners.reduce((a, b) => a + b) === faces && fair(owners, 0))
}

/** Fewest swaps that turn one numbering into another: pairs that trade places, then rings of three, two swaps each. */
export function distance(from: Owners, to: Owners) {
  const m = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  let moved = 0
  for (let i = 0; i < from.length; i++) if (from[i] !== to[i]) { m[from[i]! * 3 + to[i]!]!++; moved++ }
  const direct = Math.min(m[1]!, m[3]!) + Math.min(m[2]!, m[6]!) + Math.min(m[5]!, m[7]!)
  return direct + (moved - 2 * direct) / 3 * 2
}
export function nearest(owners: Owners, mode: Mode) {
  let best = solutions(mode)[0]!, swaps = Infinity
  for (const s of solutions(mode)) { const d = distance(owners, s); if (d < swaps) { swaps = d; best = s } }
  return { swaps, target: best }
}
export const swap = (owners: Owners, a: number, b: number): Owners =>
  owners.map((d, i) => i === a - 1 ? owners[b - 1]! : i === b - 1 ? owners[a - 1]! : d)

/** Two numbers whose swap is on a shortest way to a fair set. */
export function advise(owners: Owners, mode: Mode): [number, number] | undefined {
  const { swaps, target } = nearest(owners, mode)
  for (let a = 1; a <= owners.length; a++) for (let b = a + 1; b <= owners.length; b++) {
    if (owners[a - 1] !== owners[b - 1] && distance(swap(owners, a, b), target) === swaps - 1) return [a, b]
  }
}

/** Swaps needed in each round. The last value repeats. */
export const pars = [[1, 1, 2], [1, 2, 2, 3], [1, 2, 3, 4, 5]] as const
export function puzzle(seed: number, mode: Mode, round: number) {
  const rng = createRng(Math.imul(seed ^ (mode + 1) * 0x9e3779b1, 0x85ebca6b) ^ Math.imul(round + 1, 0xc2b2ae35))
  const list = solutions(mode), par = pars[mode][Math.min(round, pars[mode].length - 1)]!
  for (;;) {
    let owners = list[Math.floor(rng.next() * list.length)]!
    for (let i = 0; i < par;) {
      const a = 1 + Math.floor(rng.next() * owners.length), b = 1 + Math.floor(rng.next() * owners.length)
      if (owners[a - 1] === owners[b - 1]) continue
      owners = swap(owners, a, b)
      i++
    }
    // Par swaps lead back by construction, so only a shorter way has to be ruled out.
    if (!list.some(s => distance(owners, s) < par)) return { owners, par }
  }
}
