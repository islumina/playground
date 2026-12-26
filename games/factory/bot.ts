import { cycle, limit, type Input } from './sim'
import { levels, tools } from './levels'

export const routes = [
  [[11,0],[12,1],[13,0]],
  [[6,2],[7,3],[8,0,1],[13,0,1]],
  [[11,4],[13,1]],
  [[1,1],[2,4],[4,0,1],[9,3,1],[16,2],[17,3],[18,0,1]],
] as const
export function play(win = true) {
  const tape: Input[] = []
  for (const [index, route] of routes.entries()) {
    tape.push('next')
    if (win) for (const [at, tool, turn] of route) {
      tape.push({ at, action: tools[tool] })
      if (turn) tape.push({ at, action: 'Rotate' })
    }
    const l = levels[index]!
    const duration = win ? cycle * [4,5,3,5][index]! + (Math.max(l.planks,l.bricks)-1)*48 : limit
    tape.push('run', ...Array<Input>(duration).fill('tick'))
    if (!win) break
  }
  return tape
}
