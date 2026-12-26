/** Exact figures for payline games with a hold-and-respin round. */
import { linePay } from '../src/core/hold.ts'
import type { HoldMath } from '../src/core/types.ts'

export interface HoldResult {
  rtp: number
  lines: number
  hold: number
  /** The part of `hold` that comes from the prize for a full grid. */
  full: number
  shelf: number
  trigger: number
  /** Chance of a full grid, per round. */
  fullChance: number
  /** Mean pay of one hold round, in bets. */
  mean: number
  hit: number
}

export function solveHold(math: HoldMath, exactHit = true): HoldResult {
  const { columns, rows, strips, lines, pays, coin, hold } = math
  // Every reel is uniform over its stops, so each row of a reel shows strip symbols with the same chances
  // and every line has the same expected pay.
  const kinds = pays.length + (coin >= pays.length ? 1 : 0)
  const share = strips.map(strip => Array.from({ length: kinds }, (_, s) => strip.filter(x => x === s).length / strip.length))
  let line = 0
  const symbols = Array<number>(columns).fill(0)
  const walk = (column: number, chance: number) => {
    if (!chance) return
    if (column === columns) { line += chance * linePay(math, symbols).pay; return }
    for (let s = 0; s < kinds; s++) { symbols[column] = s; walk(column + 1, chance * share[column]![s]!) }
  }
  walk(0, 1)

  // Which cells start locked.
  const windows = strips.map(strip => {
    const found = new Float64Array(1 << rows)
    for (let stop = 0; stop < strip.length; stop++) {
      let mask = 0
      for (let row = 0; row < rows; row++) if (strip[(stop + row) % strip.length] === coin) mask |= 1 << row
      found[mask]! += 1 / strip.length
    }
    return found
  })
  const size = columns * rows
  const start = new Float64Array(1 << size)
  const place = (column: number, mask: number, chance: number) => {
    if (!chance) return
    if (column === columns) { start[mask]! += chance; return }
    windows[column]!.forEach((p, bits) => place(column + 1, mask | bits << column * rows, chance * p))
  }
  place(0, 0, 1)

  const ended = holdEnds(math, start)
  const mean = hold.values.reduce((sum, [value, weight]) => sum + value * weight, 0) /
    hold.values.reduce((sum, [, weight]) => sum + weight, 0)
  const last = (1 << size) - 1
  let trigger = 0, coins = 0, shelf = 0
  ended.forEach((chance, mask) => {
    if (!chance) return
    trigger += chance
    coins += chance * bits(mask) * mean
    for (let row = 0; row < rows; row++) {
      let whole = true
      for (let column = 0; column < columns; column++) if (!(mask >> column * rows + row & 1)) whole = false
      if (whole) shelf += chance * columns * mean * (hold.shelf - 1)
    }
  })
  const full = ended[last]! * hold.full / 100
  const feature = (coins + shelf) / 100 + full
  return {
    rtp: line * lines.length / 100 + feature, lines: line * lines.length / 100, hold: feature, full, shelf: shelf / 100,
    trigger, fullChance: ended[last]!, mean: feature / trigger, hit: exactHit ? hitHold(math) : NaN,
  }
}

export function bits(mask: number) {
  let n = 0
  for (; mask; mask &= mask - 1) n++
  return n
}

/** Chance of ending the hold round on each set of cells. Starts below the trigger count are dropped. */
export function holdEnds(math: HoldMath, start: Float64Array) {
  const { hold } = math
  const land = hold.land[0] / hold.land[1]
  const size = math.columns * math.rows
  const last = (1 << size) - 1
  const order = Array.from({ length: last + 1 }, (_, mask) => mask).sort((a, b) => bits(a) - bits(b))
  const fresh = new Float64Array(last + 1)
  const ended = new Float64Array(last + 1)
  for (const mask of order) {
    const count = bits(mask)
    if (count >= hold.need) fresh[mask]! += start[mask]!
    const here = fresh[mask]!
    if (!here) continue
    if (mask === last) { ended[mask]! += here; continue }
    const empty = size - count
    const nothing = (1 - land) ** empty
    // Visits before a new coin: 1 + nothing + ... up to the number of respins.
    let visits = 0
    for (let i = 0; i < hold.respins; i++) visits += nothing ** i
    ended[mask]! += here * nothing ** hold.respins
    const free = last & ~mask
    for (let add = free; add; add = (add - 1) & free) {
      const n = bits(add)
      fresh[mask | add]! += here * visits * land ** n * (1 - land) ** (empty - n)
    }
  }
  return ended
}

/**
 * Chance that a round pays. Lines pay from three of a kind, so the first three reels decide whether one does;
 * the other two only add coins.
 */
function hitHold(math: HoldMath) {
  const { rows, strips, lines, coin, hold, pays } = math
  if (strips.length !== 5 || pays.some(row => row.slice(0, 3).some(Boolean))) throw new RangeError('Expected five reels that pay from three')
  const reels = strips.map(strip => strip.map((_, stop) => {
    const cells = Array.from({ length: rows }, (_, row) => strip[(stop + row) % strip.length]!)
    return { cells, coins: cells.filter(s => s === coin).length }
  }))
  // need[n] = chance that the last two reels show at least n coins
  const need = Array<number>(hold.need + 1).fill(0)
  for (const a of reels[3]!) for (const b of reels[4]!) {
    for (let n = 0; n <= Math.min(hold.need, a.coins + b.coins); n++) need[n]! += 1 / reels[3]!.length / reels[4]!.length
  }
  const starts = [...new Map(lines.map(line => [line.slice(0, 3).join(), line])).values()]
  let hit = 0
  for (const a of reels[0]!) for (const b of reels[1]!) for (const c of reels[2]!) {
    const paid = starts.some(line => linePay(math, [a.cells[line[0]!]!, b.cells[line[1]!]!, c.cells[line[2]!]!]).pay > 0)
    hit += paid ? 1 : need[Math.max(0, hold.need - a.coins - b.coins - c.coins)]!
  }
  return hit / reels[0]!.length / reels[1]!.length / reels[2]!.length
}
