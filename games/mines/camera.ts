// One camera for the stone bed, the tiles and everything on them. World: x right, y away, z up, one cell is one unit.
import { height, width } from './rules.ts'

export const elevation = 72 * Math.PI / 180
export const distance = 80
export const span = 27
export const sun = { dir: [-.60, .34, .72], colour: [4.3, 4.0, 3.5], soft: .045 }

const s = Math.sin(elevation), c = Math.cos(elevation)
export function project(x: number, y: number, z = 0) {
  const k = distance / (distance + y * c - z * s)
  return { x: x * k, y: -(y * s + z * c) * k, k }
}
/** The board lies on its side when the window is wide, so a cell is as large as it can be. */
export function site(cell: number, wide: boolean) {
  const a = cell % width - (width - 1) / 2, b = Math.floor(cell / width) - (height - 1) / 2
  return wide ? { x: b, y: a } : { x: a, y: -b }
}
/** Scale and centre that fit the board into an area of the screen, on its side when that is wider than tall. */
export function fit(area: { x: number, y: number, width: number, height: number }) {
  const sideways = area.width > area.height, edge = .12
  const a = (sideways ? height : width) / 2 + edge, b = (sideways ? width : height) / 2 + edge
  const top = project(0, b, .3).y, bottom = project(0, -b).y, half = project(a, -b).x
  const scale = Math.min(area.width / half / 2, area.height / (bottom - top))
  return { sideways, scale, x: area.x + area.width / 2, y: area.y + area.height / 2 - (top + bottom) / 2 * scale }
}
