import type { Level } from './levels'
import { directions, offset, type Direction } from './sim'

// One BFS edge is a push. A nested flood fill finds all legal approach squares for free.
export function solve(level: Level) {
  // Reverse pulls with an empty room rule out dead squares without excluding a solution.
  const viable = new Set(level.goals)
  for (const p of viable) {
    for (const dir of directions) {
      const d = offset(dir, level.width)
      if (level.tiles[p + d] !== '#' && level.tiles[p + 2 * d] !== '#') viable.add(p + d)
    }
  }
  const queue = [{ player: level.player, crates: level.crates, path: [] as Direction[], pushes: 0 }]
  const seen = new Set<string>()
  for (let head = 0; head < queue.length; head++) {
    const { player, crates, path, pushes } = queue[head]!
    if (crates.every(p => level.goals.includes(p))) return { path, pushes }
    const walk = new Map([[player, path]])
    for (const [pos, route] of walk) {
      for (const dir of directions) {
        const d = offset(dir, level.width)
        const p = pos + d
        if (level.tiles[p] === '#' || walk.has(p)) continue
        if (!crates.includes(p)) {
          walk.set(p, [...route, dir])
          continue
        }
        if (!viable.has(p + d) || crates.includes(p + d)) continue
        const next = crates.map(c => c === p ? c + d : c).sort((a, b) => a - b)
        const key = [p, ...next].join(',')
        if (seen.has(key)) continue
        seen.add(key)
        queue.push({ player: p, crates: next, path: [...route, dir], pushes: pushes + 1 })
      }
    }
  }
  throw Error('Unsolvable: ' + level.name)
}
