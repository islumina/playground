import { levels } from './levels'
import { createSim, type Input } from './sim'

export type Run = [Input, number]
export function expand(path: readonly Run[]): Input[] {
  return path.flatMap(([input, n]) => Array<Input>(n).fill(input))
}

export function solve(level: number, maps = levels): Run[] {
  const sim = createSim(level, maps)
  sim.step('next')
  const start: Run[] = [['next', 1]]
  let beam = [{ sim, path: start, score: 0 }]
  const actions: Input[] = ['right', 'rightJump', 'idle', 'jump', 'left', 'leftJump']
  // All branches at a depth share the same ferry and patrol clock.
  for (let depth = 0; depth < 140 && beam.length; depth++) {
    const candidates = new Map<string, typeof beam[number]>()
    for (const node of beam) for (const action of actions) {
      const branch = node.sim.fork()
      let n = 0
      while (n < 8) {
        branch.step(action)
        n++
        if (branch.state().phase !== 'playing') break
      }
      const s = branch.state()
      if (s.dead) continue
      const last = node.path.at(-1)!
      const path = node.path.slice()
      if (last[0] === action) n += path.pop()![1]
      path.push([action, n])
      if (s.phase === 'cleared' || s.phase === 'finished') return path
      const key = [Math.round(s.x / 8), Math.round(s.y / 8), Math.round(s.vx), Math.round(s.vy / 2),
        s.held, s.grace, s.buffer, s.riding, ...s.crushed.map(Boolean)].join()
      const score = s.x - path.length * 3 + (s.grounded ? 4 : 0)
      if ((candidates.get(key)?.score ?? -Infinity) < score) candidates.set(key, { sim: branch, path, score })
    }
    beam = [...candidates.values()].sort((a, b) => b.score - a.score).slice(0, 64)
  }
  throw Error('unreachable')
}

// World-space take-off points. Release after the ascent, before the next landing.
const jumps = [
  [565, 918],
  [270, 457, 816, 1010, 1230],
  [60, 260, 592, 824, 1024, 1234],
  [52, 247, 470, 778, 984, 1200, 1448],
]

export function edges(level: number, start = levels[level]!.start.x) {
  return jumps[level]!.filter(x => x >= start).flatMap(x => [x, x + 92])
}

export function route(level: number, delay = () => 0, retry = false): Run[] {
  const map = levels[level]!
  const start = retry ? map.flag : map.start
  const sim = createSim(0, [{ ...map, start }])
  const changes = edges(level, start.x)
  const path: Run[] = []
  function apply(input: Input) {
    sim.step(input)
    const last = path.at(-1)
    if (last?.[0] === input) last[1]++
    else path.push([input, 1])
  }
  apply('next')
  for (let n = delay(); n > 0; n--) apply('idle')
  let edge = 0, late = delay()
  while (sim.state().phase === 'playing' && sim.state().tick < 600) {
    const target = changes[edge]
    if (target !== undefined && sim.state().x >= target && late-- === 0) {
      edge++
      late = delay()
    }
    apply(edge % 2 ? 'rightJump' : 'right')
  }
  if (sim.state().phase !== 'finished') throw Error(map.name + ' failed at ' + sim.state().x)
  return path
}
