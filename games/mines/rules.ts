import { t } from '../../src/ui/locale.ts'
import { createRng } from '../../src/core/rng.ts'

// One board size, small enough for tiles of 44 px on a screen of 360 by 640. Level sets the mines and the reasoning needed.
export const width = 7
export const height = 10
export const size = width * height
export const levels = [
  { name: t('Easy', '簡單'), mines: 9, pairs: false },
  { name: t('Medium', '普通'), mines: 13, pairs: true },
  { name: t('Hard', '困難'), mines: 16, pairs: true },
] as const
export type Level = 0 | 1 | 2

export const near = Array.from({ length: size }, (_, i) => {
  const x = i % width, y = Math.floor(i / width), out: number[] = []
  for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
    if ((a || b) && x + a >= 0 && x + a < width && y + b >= 0 && y + b < height) out.push(i + a + b * width)
  }
  return out
})

/** Cells known to hold a mine, or known to be clear, with the clues that prove it. */
export interface Step { cells: number[], mine: boolean, clues: number[], rule: 'one' | 'pair' | 'count' }

export const count = (mines: ReadonlySet<number>, cell: number) => near[cell]!.reduce((sum, i) => sum + Number(mines.has(i)), 0)

/** Opens a cell, and everything around it while the clue is zero. */
export function spread(mines: ReadonlySet<number>, open: Set<number>, cell: number, clue = (i: number) => count(mines, i)) {
  const queue = [cell]
  for (const i of queue) {
    if (open.has(i)) continue
    open.add(i)
    if (!clue(i)) queue.push(...near[i]!)
  }
}

/**
 * The next step a person can prove from what is visible. First any single clue, then any two
 * clues where the hidden cells of one lie inside the other, the total mine count being a clue too.
 */
export function deduce(clue: (cell: number) => number | undefined, known: ReadonlySet<number>, mines: number, pairs = true): Step | undefined {
  const facts: { cells: number[], need: number, from: number[] }[] = []
  for (let i = 0; i < size; i++) {
    const n = clue(i)
    if (n === undefined) continue
    const cells: number[] = []
    let need = n
    for (const j of near[i]!) if (known.has(j)) need--
    else if (clue(j) === undefined) cells.push(j)
    if (!cells.length) continue
    if (need === 0 || need === cells.length) return { cells, mine: need > 0, clues: [i], rule: 'one' }
    facts.push({ cells, need, from: [i] })
  }
  const hidden = Array.from({ length: size }, (_, i) => i).filter(i => clue(i) === undefined && !known.has(i))
  const left = mines - known.size
  if (hidden.length && (left === 0 || left === hidden.length)) return { cells: hidden, mine: left > 0, clues: [], rule: 'count' }
  if (!pairs) return
  facts.push({ cells: hidden, need: left, from: [] })
  for (const a of facts) for (const b of facts) {
    if (a === b || a.cells.length >= b.cells.length || !a.cells.every(i => b.cells.includes(i))) continue
    const cells = b.cells.filter(i => !a.cells.includes(i)), need = b.need - a.need
    if (need === 0 || need === cells.length) return { cells, mine: need > 0, clues: [...a.from, ...b.from], rule: b.from.length ? 'pair' : 'count' }
  }
}

/** Plays a board by deduction alone. Undefined if it would need a guess. */
export function solve(mines: ReadonlySet<number>, first: number, pairs: boolean) {
  const open = new Set<number>(), known = new Set<number>(), steps = { one: 0, pair: 0, count: 0 }
  const counts = near.map((_, i) => count(mines, i)), number = (i: number) => counts[i]!
  const clue = (i: number) => open.has(i) ? counts[i] : undefined
  spread(mines, open, first, number)
  while (open.size < size - mines.size) {
    const step = deduce(clue, known, mines.size, pairs)
    if (!step) return
    steps[step.rule]++
    for (const i of step.cells) if (step.mine) known.add(i)
    else spread(mines, open, i, number)
  }
  return steps
}

/** Draws boards until one can be finished without a guess. The first cell and its neighbours are always clear. */
export function lay(seed: number, level: Level, first: number) {
  const { mines: total, pairs } = levels[level], clear = new Set([first, ...near[first]!])
  const rng = createRng(Math.imul(seed ^ (level + 1) * 0x9e3779b1, 0x85ebca6b) ^ Math.imul(first + 1, 0xc2b2ae35))
  for (let tries = 1; ; tries++) {
    const pool = Array.from({ length: size }, (_, i) => i).filter(i => !clear.has(i))
    for (let i = 0; i < total; i++) {
      const j = i + Math.floor(rng.next() * (pool.length - i))
      ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
    }
    const mines = pool.slice(0, total).sort((a, b) => a - b), steps = solve(new Set(mines), first, pairs)
    // Medium and hard boards must need two clues at once at least three times.
    if (steps && (!pairs || steps.pair >= 3)) return { mines, tries, steps }
  }
}
