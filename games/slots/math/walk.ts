/** Exact figures for walking-wild games: a linear system over (reels held, respin number). */
import type { WalkMath } from '../src/core/types.ts'

export interface WalkResult {
  rtp: number
  /** RTP share of each spin of a round: paid spin, respin 1, 2, ... */
  byTurn: number[]
  /** Chance that a paid spin starts a walk. */
  trigger: number
  /** Mean number of free respins per walk. */
  respins: number
  hit: number
}

export function solveWalk(math: WalkMath, exactHit = true): WalkResult {
  const { columns, rows, strips, pays, wild, ladder } = math
  // Per reel: chance of a wild in the window, and for windows without one, the chance and mean count of each symbol.
  const reels = strips.map(strip => {
    const length = strip.length
    let landed = 0
    const none = Array<number>(wild).fill(0)
    const mean = Array<number>(wild).fill(0)
    for (let stop = 0; stop < length; stop++) {
      const window = Array.from({ length: rows }, (_, row) => strip[(stop + row) % length]!)
      if (window.includes(wild)) { landed++; continue }
      for (let symbol = 0; symbol < wild; symbol++) {
        const count = window.filter(s => s === symbol).length
        mean[symbol]! += count / length
        if (!count) none[symbol]! += 1 / length
      }
    }
    return { land: landed / length, mean, none }
  })
  const masks = 1 << columns
  // value[from] = expected pay of one spin that starts with `from` held; next[from][to] = chance the next spin holds `to`.
  const value = new Float64Array(masks)
  const next = Array.from({ length: masks }, () => new Float64Array(masks))
  for (let from = 0; from < masks; from++) {
    for (let held = from; held < masks; held = (held + 1) | from) {
      let chance = 1
      for (let column = 0; column < columns; column++) {
        if (!(from >> column & 1) && held >> column & 1) chance *= reels[column]!.land
      }
      // mean and none already carry the chance of a window without a wild.
      const rest = reels.map((reel, column) => held >> column & 1 ? 1 : 1 - reel.land)
      const after = [1]
      for (let column = columns - 1; column >= 0; column--) after.unshift(after[0]! * rest[column]!)
      if (chance) {
        next[from]![held >> 1]! += chance * after[0]!
        for (let symbol = 0; symbol < wild; symbol++) {
          let ways = 1
          for (let count = 0; count <= columns; count++) {
            const each = pays[symbol]![count] ?? 0
            const stop = count === columns ? 1 : held >> count & 1 ? 0 : reels[count]!.none[symbol]!
            if (each) value[from]! += chance * each * ways * stop * (count === columns ? 1 : after[count + 1]!)
            if (count < columns) ways *= held >> count & 1 ? 1 : reels[count]!.mean[symbol]!
          }
        }
      }
      if (held === masks - 1) break
    }
  }
  const byTurn: number[] = []
  let state = new Float64Array(masks)
  state[0] = 1
  let respins = 0
  for (let turn = 0; ; turn++) {
    const multiplier = ladder[Math.min(turn, ladder.length - 1)]!
    let pay = 0
    const to = new Float64Array(masks)
    for (let from = 0; from < masks; from++) {
      if (!state[from]) continue
      pay += state[from]! * value[from]!
      for (let mask = 1; mask < masks; mask++) to[mask]! += state[from]! * next[from]![mask]!
    }
    byTurn.push(pay * multiplier / 100)
    const alive = to.reduce((a, b) => a + b, 0)
    if (alive < 1e-18) break
    respins += alive
    state = to
  }
  const trigger = 1 - next[0]![0]!
  return { rtp: byTurn.reduceRight((a, b) => a + b, 0), byTurn, trigger, respins: respins / trigger, hit: exactHit ? hitWalk(math) : NaN }
}

/** Chance that a round pays anything. Follows the paid spin and, when it pays nothing, the walk after it. */
function hitWalk(math: WalkMath) {
  const { columns, rows, strips, pays, wild } = math
  const masks = 1 << columns
  const least = Math.min(...pays.flatMap(row => row.flatMap((pay, count) => pay ? [count] : [])))
  // A spin pays when some symbol is on the first `least` reels, so only the set of symbols in each window matters.
  const sets = strips.map(strip => {
    const found = new Map<number, number>()
    for (let stop = 0; stop < strip.length; stop++) {
      let set = 0
      for (let row = 0; row < rows; row++) {
        const symbol = strip[(stop + row) % strip.length]!
        set = symbol === wild ? -1 : set < 0 ? -1 : set | 1 << symbol
        if (set < 0) break
      }
      found.set(set, (found.get(set) ?? 0) + 1 / strip.length)
    }
    return found
  })
  const all = (1 << wild) - 1
  const matrix = Array.from({ length: masks }, () => new Float64Array(masks + 1))
  for (let from = 0; from < masks; from++) {
    let states = new Map<string, [number, number, number]>([['', [all, 0, 1]]])
    for (let column = 0; column < columns; column++) {
      const grown = new Map<string, [number, number, number]>()
      const options: [number, number][] = from >> column & 1 ? [[-1, 1]] : [...sets[column]!]
      for (const [common, held, chance] of states.values()) {
        for (const [set, p] of options) {
          const shared = column < least ? common & set : common
          const mask = set < 0 ? held | 1 << column : held
          const key = shared + ',' + mask
          const old = grown.get(key)
          if (old) old[2] += chance * p
          else grown.set(key, [shared, mask, chance * p])
        }
      }
      states = grown
    }
    // miss[from] = sum over losing spins of chance * miss[held >> 1], and miss[nothing held after a spin] = 1
    matrix[from]![from]! += 1
    for (const [common, held, chance] of states.values()) {
      if (common) continue
      if (held >> 1) matrix[from]![held >> 1]! -= chance
      else matrix[from]![masks]! += chance
    }
  }
  return 1 - solve(matrix)[0]!
}

/** Gaussian elimination with partial pivoting on an augmented matrix. */
export function solve(matrix: Float64Array[]) {
  const n = matrix.length
  for (let i = 0; i < n; i++) {
    let best = i
    for (let r = i + 1; r < n; r++) if (Math.abs(matrix[r]![i]!) > Math.abs(matrix[best]![i]!)) best = r
    ;[matrix[i], matrix[best]] = [matrix[best]!, matrix[i]!]
    const pivot = matrix[i]!
    for (let r = 0; r < n; r++) {
      const factor = matrix[r]![i]! / pivot[i]!
      if (r === i || !factor) continue
      for (let c = i; c <= n; c++) matrix[r]![c]! -= factor * pivot[c]!
    }
  }
  return matrix.map((row, i) => row[n]! / row[i]!)
}
