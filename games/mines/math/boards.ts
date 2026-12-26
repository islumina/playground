// node games/mines/math/boards.ts: how often a random board needs no guess, and what a finished one costs.
import { writeFileSync } from 'node:fs'
import { height, lay, levels, size, width, type Level } from '../rules.ts'

const table: Record<string, object> = {}
for (const level of [0, 1, 2] as const satisfies Level[]) {
  const n = 1500, times: number[] = [], tries: number[] = []
  let one = 0, pair = 0, count = 0
  for (let i = 0; i < n; i++) {
    const t = performance.now(), board = lay(i, level, i * 37 % size)
    times.push(performance.now() - t); tries.push(board.tries)
    one += board.steps.one; pair += board.steps.pair; count += board.steps.count
  }
  times.sort((a, b) => a - b); tries.sort((a, b) => a - b)
  table[levels[level].name] = {
    mines: levels[level].mines, density: +(levels[level].mines / size).toFixed(3), triesMean: +(tries.reduce((a, b) => a + b) / n).toFixed(1), triesP99: tries[Math.floor(n * .99)], triesMax: tries.at(-1),
    singleClueSteps: +(one / n).toFixed(1), twoClueSteps: +(pair / n).toFixed(1), countSteps: +(count / n).toFixed(1), msP50: +times[n >> 1]!.toFixed(2), msP99: +times[Math.floor(n * .99)]!.toFixed(1),
  }
}
console.table(table)
writeFileSync(new URL('boards.json', import.meta.url), JSON.stringify({ width, height, boards: 1500, table }, null, 1) + '\n')
