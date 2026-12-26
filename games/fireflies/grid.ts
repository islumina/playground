// Forty pads, five by eight. The rows lie along the longer side of the screen.
import { grain } from '../../src/table/paint'
import { pads } from './rules'

export interface Spot { x: number, y: number, size: number }
/** Middle and width of each pad's cell, in the same units as the area. */
export function grid(width: number, height: number) {
  const wide = width > height, columns = wide ? 8 : 5, rows = pads / columns, edge = 6
  const w = (width - edge * 2) / columns, h = (height - edge * 2) / rows
  // Cells wider than they are tall would leave gaps between the columns, so the pond keeps to the middle.
  const cell = Math.min(w, h * 1.35), left = (width - cell * columns) / 2
  return {
    columns, rows, left, top: edge, width: cell, height: h,
    spots: Array.from({ length: pads }, (_, i): Spot => {
      const column = i % columns, row = Math.floor(i / columns), size = Math.min(cell, h)
      return {
        x: left + (column + .5) * cell + (grain(i) - .5) * (cell - size * .86) * .7,
        y: edge + (row + .5) * h + (grain(i + 50) - .5) * (h - size * .86) * .7,
        size: size * (.86 + grain(i + 90) * .1),
      }
    }),
  }
}
