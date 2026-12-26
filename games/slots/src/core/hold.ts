import type { Rng } from './rng.ts'
import type { Coin, HoldMath, Step, Win } from './types.ts'

/** Best pay on one line. Wilds pay as themselves when that beats the symbol they stand in for. */
export function linePay(math: HoldMath, symbols: ArrayLike<number>) {
  const { wild, coin, pays } = math
  let wilds = 0
  while (wilds < symbols.length && symbols[wilds] === wild) wilds++
  const own = pays[wild]![wilds] ?? 0
  const symbol = symbols[wilds]
  if (symbol === undefined || symbol === coin) return { symbol: wild, count: wilds, pay: own }
  let count = wilds
  while (count < symbols.length && (symbols[count] === symbol || symbols[count] === wild)) count++
  const pay = pays[symbol]![count] ?? 0
  return pay >= own ? { symbol, count, pay } : { symbol: wild, count: wilds, pay: own }
}

export function createHold(math: HoldMath) {
  const { columns, rows, strips, lines, coin, hold, cap } = math
  const size = columns * rows
  const values = hold.values.flatMap(([value, weight]) => Array<number>(weight).fill(value))

  return (rng: Rng, steps?: Step[]) => {
    const grid = new Uint8Array(size)
    const stops = strips.map((strip, column) => {
      const stop = rng.below(strip.length)
      for (let row = 0; row < rows; row++) grid[column * rows + row] = strip[(stop + row) % strip.length]!
      return stop
    })
    const wins: Win[] = []
    let pay = 0
    const symbols = new Uint8Array(columns)
    for (const line of lines) {
      for (let column = 0; column < columns; column++) symbols[column] = grid[column * rows + line[column]!]!
      const best = linePay(math, symbols)
      if (!best.pay) continue
      pay += best.pay
      if (steps) wins.push({ ...best, cells: line.slice(0, best.count).map((row, column) => column * rows + row) })
    }
    steps?.push({ type: 'spin', grid: [...grid], stops, held: 0, free: 0, multiplier: 1, wins, pay })

    const board = new Int32Array(size)
    const draw = (cell: number): Coin => ({ cell, value: board[cell] = values[rng.below(values.length)]! })
    let count = 0
    for (const symbol of grid) if (symbol === coin) count++
    if (count >= hold.need) {
      const start: Coin[] = []
      for (let cell = 0; cell < size; cell++) if (grid[cell] === coin) start.push(draw(cell))
      let left = hold.respins
      steps?.push({ type: 'hold', coins: start, left })
      const complete = () => Array.from({ length: rows }, (_, row) => row)
        .filter(row => strips.every((_, column) => board[column * rows + row]! > 0))
      while (left > 0 && count < size) {
        const coins: Coin[] = []
        for (let cell = 0; cell < size; cell++) {
          if (!board[cell] && rng.below(hold.land[1]) < hold.land[0]) coins.push(draw(cell))
        }
        count += coins.length
        left = coins.length ? hold.respins : left - 1
        steps?.push({ type: 'respin', coins, left, shelves: complete() })
      }
      const full = complete()
      let amount = count === size ? hold.full : 0
      for (let cell = 0; cell < size; cell++) amount += board[cell]! * (full.includes(cell % rows) ? hold.shelf : 1)
      steps?.push({ type: 'hold-end', pay: amount, full: count === size })
      pay += amount
    }
    // The largest possible round is below the cap, which the tests check, so nothing is ever cut.
    return { pay: Math.min(pay, cap), capped: pay > cap }
  }
}
