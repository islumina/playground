import type { Rng } from './rng.ts'
import type { Step, TumbleMath, Win } from './types.ts'

export function tierOf(tiers: readonly number[], count: number) {
  let tier = -1
  while (tier + 1 < tiers.length && count >= tiers[tier + 1]!) tier++
  return tier
}

export function createTumble(math: TumbleMath) {
  const { columns, rows, weights, tiers, pays, ladder, free, cap } = math
  const size = columns * rows
  const scatter = weights.length - 1
  const bag = Uint8Array.from(weights.flatMap((weight, symbol) => Array<number>(weight).fill(symbol)))
  const top = ladder.length - 1

  return (rng: Rng, steps?: Step[]) => {
    const grid = new Uint8Array(size)
    const counts = new Uint8Array(weights.length)
    let pay = 0
    let level = 0
    let capped = false

    function wins(): Win[] {
      const found: Win[] = []
      for (let symbol = 0; symbol < scatter; symbol++) {
        const tier = tierOf(tiers, counts[symbol]!)
        if (tier < 0) continue
        const cells: number[] = []
        for (let i = 0; i < size; i++) if (grid[i] === symbol) cells.push(i)
        found.push({ symbol, count: counts[symbol]!, cells, pay: pays[symbol]![tier]! })
      }
      return found
    }

    /** Pays the grid as it stands and removes what paid. Returns the cells removed. */
    function settle(show: (multiplier: number, found: Win[], amount: number) => void) {
      const found = wins()
      const multiplier = ladder[Math.min(level, top)]!
      let amount = found.reduce((sum, win) => sum + win.pay, 0) * multiplier
      if (pay + amount >= cap) { amount = cap - pay; capped = true }
      pay += amount
      show(multiplier, found, amount)
      if (found.length) level++
      return found.flatMap(win => win.cells)
    }

    function spin(left: number) {
      counts.fill(0)
      for (let i = 0; i < size; i++) counts[grid[i] = bag[rng.below(bag.length)]!]!++
      let removed = settle((multiplier, found, amount) => steps?.push({
        type: 'spin', grid: [...grid], stops: null, held: 0, free: left, multiplier, wins: found, pay: amount,
      }))
      while (removed.length && !capped) {
        const gone = new Set(removed)
        for (const cell of removed) counts[grid[cell]!]!--
        for (let column = 0; column < columns; column++) {
          let to = column * rows + rows - 1
          for (let from = to; from >= column * rows; from--) if (!gone.has(from)) grid[to--] = grid[from]!
          for (; to >= column * rows; to--) counts[grid[to] = bag[rng.below(bag.length)]!]!++
        }
        const before = removed
        removed = settle((multiplier, found, amount) => steps?.push({
          type: 'tumble', removed: before, grid: [...grid], multiplier, wins: found, pay: amount,
        }))
      }
      return counts[scatter]!
    }

    function award(spins: number, total: number) {
      if (!steps) return
      const cells: number[] = []
      for (let i = 0; i < size; i++) if (grid[i] === scatter) cells.push(i)
      steps.push({ type: 'free', spins, total, cells })
    }

    const first = spin(0)
    if (first >= free.need && !capped) {
      let total = free.spins
      award(total, total)
      // The multiplier starts over once, then keeps what it has climbed for all the free spins.
      level = 0
      for (let done = 0; done < total && !capped; done++) {
        const seen = spin(total - done)
        const more = Math.min(free.more, free.most - total)
        if (seen >= free.again && more > 0 && !capped) {
          total += more
          award(more, total)
        }
      }
    }
    return { pay, capped }
  }
}
