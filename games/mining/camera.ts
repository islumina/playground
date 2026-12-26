// One camera for the painted ground, the rigs and everything placed on them.
// World: x right, y away, z up, in units of a rig's footprint radius.
import { plots } from './rules.ts'

export const elevation = 54 * Math.PI / 180
export const distance = 36
export const span = 34
export const sun = { dir: [-.62, .30, .62], colour: [5.2, 4.7, 4.0], soft: .035 }
const pitch = 2.7

const s = Math.sin(elevation), c = Math.cos(elevation)
export function project(x: number, y: number, z = 0) {
  const k = distance / (distance + y * c - z * s)
  return { x: x * k, y: -(y * s + z * c) * k, k }
}
/** Centre of a plot, slightly off the grid so the field does not look ruled. */
export const sites = plots.map(({ q, r }, i) => ({
  x: (q + r / 2) * pitch + Math.sin(i * 7.3) * .16,
  y: -r * pitch * .9 + Math.cos(i * 4.1) * .16,
}))
