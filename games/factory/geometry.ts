import type { Level } from './levels'

export const width = 820, height = 600, rx = 80, ry = 48, rise = 32
export function depth(i: number) { return i % 5 + Math.floor(i / 5) }
export function project(i: number, h: number) {
  return { x: width / 2 + (i % 5 - Math.floor(i / 5)) * rx, y: 111 + depth(i) * ry - rise * h }
}

export function pick(level: Level, x: number, y: number) {
  let best = -1
  level.heights.forEach((h, i) => {
    if (h < 0 || depth(i) < depth(best)) return
    const p = project(i,h)
    if (Math.abs(x-p.x)/rx + Math.abs(y-p.y)/ry <= 1) best = i
  })
  return best
}
