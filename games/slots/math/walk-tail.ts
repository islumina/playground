/** Spread of walking-wild rounds, and an upper bound on what the cap takes from the RTP. */
import type { WalkMath } from '../src/core/types.ts'

/** spins[held] maps `next held * 2^32 + pay` to its chance, before the multiplier. */
export function spinPays(math: WalkMath) {
  const { columns, rows, strips, pays, wild } = math
  return Array.from({ length: 1 << columns }, (_, from) => {
    // State after some reels: symbols still running with their ways, pay so far, reels held.
    let states = new Map<string, { ways: Map<number, number>, pay: number, held: number, chance: number }>()
    states.set('', { ways: new Map(Array.from({ length: wild }, (_, s) => [s, 1])), pay: 0, held: from, chance: 1 })
    for (let column = 0; column < columns; column++) {
      const strip = strips[column]!
      const windows = new Map<string, { cells: number[], chance: number }>()
      if (from >> column & 1) windows.set('wild', { cells: [wild], chance: 1 })
      else for (let stop = 0; stop < strip.length; stop++) {
        let cells = Array.from({ length: rows }, (_, row) => strip[(stop + row) % strip.length]!)
        if (cells.includes(wild)) cells = [wild]
        const key = [...cells].sort().join()
        const old = windows.get(key)
        if (old) old.chance += 1 / strip.length
        else windows.set(key, { cells, chance: 1 / strip.length })
      }
      const grown: typeof states = new Map()
      for (const state of states.values()) for (const { cells, chance } of windows.values()) {
        const landed = cells[0] === wild
        const held = landed ? state.held | 1 << column : state.held
        const ways = new Map<number, number>()
        let pay = state.pay
        for (const [symbol, before] of state.ways) {
          const here = landed ? 1 : cells.filter(s => s === symbol).length
          if (here) ways.set(symbol, before * here)
          else pay += (pays[symbol]![column] ?? 0) * before
        }
        const key = [...ways].join(';') + '|' + pay + '|' + held
        const old = grown.get(key)
        if (old) old.chance += state.chance * chance
        else grown.set(key, { ways, pay, held, chance: state.chance * chance })
      }
      states = grown
    }
    const found = new Map<number, number>()
    for (const { ways, pay, held, chance } of states.values()) {
      let amount = pay
      for (const [symbol, count] of ways) amount += (pays[symbol]![columns] ?? 0) * count
      const key = (held >> 1) * 2 ** 32 + amount
      found.set(key, (found.get(key) ?? 0) + chance)
    }
    return found
  })
}

export interface WalkTail {
  rtp: number
  deviation: number
  /** The cap takes at most this much of the RTP. */
  bound: number
  theta: number
  /** Largest pay of one spin, in bets, with the multiplier. */
  best: number
}

/** Solves value[turn][held] = sum of chance * (weight(pay) combined with the value after it) over the respins. */
export function walkTail(math: WalkMath, spins = spinPays(math)): WalkTail {
  const { ladder } = math
  const top = ladder.length - 1
  const moves = spins.map(spin => [...spin].map(([key, chance]) => ({ to: Math.floor(key / 2 ** 32), pay: key % 2 ** 32 / 100, chance })))
  /** Runs `step` from the last multiplier back to the paid spin. The last one repeats, so it is run until it settles. */
  const back = <T>(end: T, step: (turn: number, held: number, after: (to: number) => T) => T, same: (a: T, b: T) => boolean) => {
    let after: T[] = moves.map(() => end)
    for (let pass = 0; ; pass++) {
      const now = moves.map((_, held) => step(top, held, to => to ? after[to]! : end))
      const settled = now.every((value, i) => same(value, after[i]!))
      after = now
      if (settled) break
      if (pass > 5000) return null
    }
    for (let turn = top - 1; turn >= 0; turn--) {
      const next = after
      after = moves.map((_, held) => step(turn, held, to => to ? next[to]! : end))
    }
    return after[0]!
  }
  const [mean, square] = back<[number, number]>([0, 0], (turn, held, after) => {
    let first = 0, second = 0
    for (const { to, pay, chance } of moves[held]!) {
      const won = pay * ladder[turn]!
      const [m, q] = after(to)
      first += chance * (won + m)
      second += chance * (won * won + 2 * won * m + q)
    }
    return [first, second]
  }, (a, b) => Math.abs(a[1] - b[1]) <= 1e-13 * b[1])!
  let bound = Infinity
  let best = { theta: 0 }
  // (x - cap)+ <= exp(theta * (x - cap)) / (e * theta) for any theta > 0: take the best of a few.
  for (let theta = 0.0005; theta < 0.05; theta *= 1.15) {
    const moment = back<number>(1, (turn, held, after) => moves[held]!.reduce(
      (sum, { to, pay, chance }) => sum + chance * Math.exp(theta * pay * ladder[turn]!) * after(to), 0,
    ), (a, b) => Math.abs(a - b) <= 1e-15 * b)
    if (moment === null || !Number.isFinite(moment)) break
    const value = Math.exp(-theta * math.cap / 100 - 1) / theta * moment
    if (value < bound) { bound = value; best = { theta } }
  }
  const largest = Math.max(...moves.flatMap((list, held) => list.map(move => move.pay * (held ? ladder[top]! : 1))))
  return { rtp: mean, deviation: Math.sqrt(square - mean * mean), bound, theta: best.theta, best: largest }
}
