/**
 * Exact figures for pay-anywhere tumbling games. Only the number of each symbol on the grid matters, not
 * where it lies, so the state is a multiset. All chance is pushed through every multiset, tumble by tumble.
 */
import { tierOf } from '../src/core/tumble.ts'
import type { TumbleMath } from '../src/core/types.ts'

export interface Tumbles {
  /** paid[t][symbol][tier] = chance that the t-th settling of the grid pays that symbol at that tier. */
  paid: number[][][]
  /** end[t][c] = chance that a spin has exactly t paying tumbles and ends with c scatters. */
  end: number[][]
}

/**
 * Runs one spin over every multiset. Does not depend on the paytable or the ladder, unless `tilt` is given:
 * then every settling also scales the chance by exp(tilt.theta * pay), pay in bets with the ladder from tilt.level,
 * and `end` holds E[exp(theta * spin pay); t tumbles, c scatters] instead of plain chances.
 */
export function runTumbles(math: TumbleMath, tilt?: { theta: number, level: number }): Tumbles {
  const { weights, tiers } = math
  const size = math.columns * math.rows
  const kinds = weights.length
  const scatter = kinds - 1
  const total = weights.reduce((a, b) => a + b, 0)
  const chance = weights.map(weight => weight / total)
  // Rank of a multiset = sum over j of C(prefix_j + j, j + 1), where prefix_j is the count of symbols 0..j.
  const step = kinds
  const table = new Int32Array((size + 2) * step)
  for (let j = 0; j < kinds; j++) for (let prefix = 0; prefix <= size + 1; prefix++) {
    let value = 1
    for (let i = 0; i <= j; i++) value = value * (prefix + i) / (i + 1)
    table[prefix * step + j] = Math.round(value)
  }
  const states = table[(size + 1) * step + kinds - 1]!
  // Full grids sit at the top of the array and partial ones below, so one array serves both.
  const mass = new Float64Array(states)
  mass[0] = 1
  const counts = new Int32Array(kinds)
  const prefix = new Int32Array(kinds)
  const result: Tumbles = { paid: [], end: [] }
  const tier = Int8Array.from({ length: size + 1 }, (_, count) => tierOf(tiers, count))

  /** Adds one random symbol to every multiset of n symbols. */
  function grow(n: number) {
    const last = kinds - 1
    const tail = table[n * step + last]!
    const tailStep = table[(n + 1) * step + last]! - tail
    const near = last - 1
    const visit = (j: number, before: number, rank: number) => {
      if (j < near) {
        for (let p = before; p <= n; p++) {
          prefix[j] = p
          visit(j + 1, p, rank + table[p * step + j]!)
        }
        return
      }
      for (let p = before; p <= n; p++) {
        const at = table[p * step + near]!
        const index = rank + at + tail
        const here = mass[index]!
        if (here === 0) continue
        mass[index] = 0
        let to = index + tailStep
        mass[to]! += here * chance[last]!
        to += table[(p + 1) * step + near]! - at
        mass[to]! += here * chance[near]!
        for (let s = near - 1; s >= 0; s--) {
          const cell = prefix[s]! * step + s
          to += table[cell + step]! - table[cell]!
          mass[to]! += here * chance[s]!
        }
      }
    }
    visit(0, 0, 0)
  }

  /** Pays every full grid and moves its chance to what is left after the paid symbols go. */
  function settle() {
    let going = 0
    const multiplier = math.ladder[Math.min((tilt?.level ?? 0) + result.end.length, math.ladder.length - 1)]!
    const end = Array<number>(size + 1).fill(0)
    const paid = Array.from({ length: scatter }, () => Array<number>(tiers.length).fill(0))
    // left = symbols that stay so far, to = rank of what stays.
    const visit = (j: number, before: number, rank: number, left: number, to: number) => {
      for (let p = j === scatter ? size : before; p <= size; p++) {
        const count = p - before
        const next = rank + table[p * step + j]!
        const stay = j < scatter && tier[count]! >= 0 ? left : left + count
        const rest = to + table[stay * step + j]!
        if (j < scatter) { counts[j] = count; visit(j + 1, p, next, stay, rest); continue }
        let here = mass[next]!
        if (here === 0) return
        mass[next] = 0
        if (tilt) {
          let pay = 0
          for (let s = 0; s < scatter; s++) if (tier[counts[s]!]! >= 0) pay += math.pays[s]![tier[counts[s]!]!]!
          here *= Math.exp(tilt.theta * pay * multiplier / 100)
        }
        if (stay === size) { end[count]! += here; return }
        going += here
        mass[rest]! += here
        for (let s = 0; s < scatter; s++) if (tier[counts[s]!]! >= 0) paid[s]![tier[counts[s]!]!]! += here
      }
    }
    visit(0, 0, 0, 0, 0)
    result.paid.push(paid)
    result.end.push(end)
    return going
  }

  for (let n = 0; n < size; n++) grow(n)
  // What is left after this is below 1e-13 of all rounds and is not counted.
  while (settle() > 1e-13) {
    for (let n = 0; n < size; n++) grow(n)
  }
  return result
}

export interface TumbleResult {
  rtp: number
  base: number
  free: number
  trigger: number
  /** Mean pay of one free-spin round, in bets. */
  mean: number
  /** Mean number of free spins per round of them. */
  spins: number
  hit: number
}

export function solveTumble(math: TumbleMath, { paid, end }: Tumbles): TumbleResult {
  const { ladder, free, pays } = math
  // Expected pay of each settling before the multiplier, in hundredths of the bet.
  const pay = paid.map(kinds => kinds.reduce((sum, row, symbol) => sum + row.reduce((a, p, tier) => a + p * pays[symbol]![tier]!, 0), 0))
  const top = ladder.length - 1
  const at = (level: number) => ladder[Math.min(level, top)]!
  const spinPay = (level: number) => pay.reduce((sum, amount, t) => sum + amount * at(level + t), 0) / 100
  const base = spinPay(0)
  const trigger = end.reduce((sum, row) => sum + row.slice(free.need).reduce((a, b) => a + b, 0), 0)
  // State: spins awarded so far, level. Walk forward one free spin at a time.
  let state = new Map<number, number>([[free.spins * 100, 1]])
  let mean = 0
  let spins = 0
  for (let done = 0; state.size; done++) {
    const next = new Map<number, number>()
    for (const [key, chance] of state) {
      const total = Math.floor(key / 100)
      const level = key % 100
      if (done >= total) continue
      mean += chance * spinPay(level)
      spins += chance
      end.forEach((row, t) => {
        const again = row.slice(free.again).reduce((a, b) => a + b, 0)
        const none = row.slice(0, free.again).reduce((a, b) => a + b, 0)
        const to = Math.min(level + t, top)
        const more = Math.min(total + free.more, free.most) * 100 + to
        next.set(total * 100 + to, (next.get(total * 100 + to) ?? 0) + chance * none)
        next.set(more, (next.get(more) ?? 0) + chance * again)
      })
    }
    state = next
  }
  return {
    rtp: base + trigger * mean, base, free: trigger * mean, trigger, mean, spins,
    // A round that starts free spins without any win yet may still end with nothing; see hitTumble.
    hit: hitTumble(math, end),
  }
}

/** Chance that a round pays anything. */
function hitTumble({ free }: TumbleMath, end: number[][]) {
  const quiet = end[0]!
  const few = quiet.slice(0, free.again).reduce((a, b) => a + b, 0)
  const many = quiet.slice(free.again).reduce((a, b) => a + b, 0)
  // Chance that all free spins stay empty, with `left` to play and `total` awarded.
  const memo = new Map<number, number>()
  const empty = (left: number, total: number): number => {
    if (!left) return 1
    const key = left * 1000 + total
    const known = memo.get(key)
    if (known !== undefined) return known
    const more = Math.min(free.more, free.most - total)
    const value = few * empty(left - 1, total) + many * empty(left - 1 + more, total + more)
    memo.set(key, value)
    return value
  }
  const none = quiet.slice(0, free.need).reduce((a, b) => a + b, 0)
  const started = quiet.slice(free.need).reduce((a, b) => a + b, 0)
  return 1 - none - started * empty(free.spins, free.spins)
}

/**
 * Upper bound on what the cap takes from the RTP, in bets per bet. For any theta > 0,
 * (x - cap)+ <= exp(theta * (x - cap)) / (e * theta), so the mean of exp(theta * pay) is enough.
 * tilted[level] comes from runTumbles with that starting level.
 */
export function capBound(math: TumbleMath, theta: number, tilted: number[][][]) {
  const { free, ladder } = math
  const top = ladder.length - 1
  const part = (level: number, from: number, to: number) =>
    tilted[level]!.map(row => row.slice(from, to).reduce((a, b) => a + b, 0))
  const memo = new Map<string, number>()
  const rest = (left: number, total: number, level: number): number => {
    if (!left) return 1
    const key = [left, total, level].join()
    const known = memo.get(key)
    if (known !== undefined) return known
    const more = Math.min(free.more, free.most - total)
    let value = 0
    part(level, 0, free.again).forEach((m, t) => { if (m) value += m * rest(left - 1, total, Math.min(level + t, top)) })
    part(level, free.again, Infinity).forEach((m, t) => { if (m) value += m * rest(left - 1 + more, total + more, Math.min(level + t, top)) })
    memo.set(key, value)
    return value
  }
  const none = part(0, 0, free.need).reduce((a, b) => a + b, 0)
  const start = part(0, free.need, Infinity).reduce((a, b) => a + b, 0)
  const mean = none + start * rest(free.spins, free.spins, 0)
  return { mean, bound: Math.exp(-theta * math.cap / 100 - 1) / theta * mean }
}
