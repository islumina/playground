import type { Rng } from './rng.ts'
import type { Step, WalkMath, Win } from './types.ts'

export function createWalk(math: WalkMath) {
  const { columns, rows, strips, pays, wild, ladder, cap } = math
  const size = columns * rows

  return (rng: Rng, steps?: Step[]) => {
    const grid = new Uint8Array(size)
    let pay = 0
    let capped = false
    let held = 0
    let turn = 0
    do {
      const multiplier = ladder[Math.min(turn, ladder.length - 1)]!
      const from = held
      const stops: number[] = []
      for (let column = 0; column < columns; column++) {
        if (from >> column & 1) {
          stops.push(-1)
          for (let row = 0; row < rows; row++) grid[column * rows + row] = wild
          continue
        }
        const strip = strips[column]!
        const stop = rng.below(strip.length)
        stops.push(stop)
        for (let row = 0; row < rows; row++) {
          const symbol = strip[(stop + row) % strip.length]!
          grid[column * rows + row] = symbol
          if (symbol === wild) held |= 1 << column
        }
      }
      const shown = steps ? [...grid] : []
      for (let column = 0; column < columns; column++) {
        if (held >> column & 1) for (let row = 0; row < rows; row++) grid[column * rows + row] = wild
      }
      const wins: Win[] = []
      let amount = 0
      for (let symbol = 0; symbol < wild; symbol++) {
        let ways = 1
        let count = 0
        while (count < columns) {
          let here = held >> count & 1
          if (!here) for (let row = 0; row < rows; row++) if (grid[count * rows + row] === symbol) here++
          if (!here) break
          ways *= here
          count++
        }
        const each = pays[symbol]![count] ?? 0
        if (!each) continue
        amount += each * ways
        if (steps) {
          const cells: number[] = []
          for (let cell = 0; cell < count * rows; cell++) if (grid[cell] === symbol || grid[cell] === wild) cells.push(cell)
          wins.push({ symbol, count, cells, pay: each * ways })
        }
      }
      amount *= multiplier
      if (pay + amount >= cap) { amount = cap - pay; capped = true }
      pay += amount
      steps?.push({ type: 'spin', grid: shown, stops, held: from, free: turn, multiplier, wins, pay: amount })
      held >>= 1
      turn++
    } while (held && !capped)
    return { pay, capped }
  }
}
