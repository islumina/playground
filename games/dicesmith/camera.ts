// One camera for the bench, the trays, the plates and the dice. World: x right, y away, z up, one plate is just under one unit.
export const elevation = 60 * Math.PI / 180
export const distance = 30
export const span = 24
export const sun = { dir: [-.58, .40, .70], colour: [4.4, 4.0, 3.3], soft: .05 }
/** Trays hold a die at the left and six plates: in one row on a wide screen, in two rows of three on a tall one. */
export const trays = {
  wide: { width: 7.7, depth: 1.34, pitch: 1.95, first: 1.72, step: 1.08, columns: 6 },
  tall: { width: 4.75, depth: 2.36, pitch: 2.86, first: 1.86, step: 1.06, columns: 3 },
} as const
export type Shape = keyof typeof trays
export const floor = .10
export const plate = .20

const s = Math.sin(elevation), c = Math.cos(elevation)
export function project(x: number, y: number, z = 0) {
  const k = distance / (distance + y * c - z * s)
  return { x: x * k, y: -(y * s + z * c) * k, k }
}
export const rowOf = (die: number, dice: number, shape: Shape) => ((dice - 1) / 2 - die) * trays[shape].pitch
export function slot(die: number, place: number, dice: number, shape: Shape) {
  const { width, first, step, columns } = trays[shape]
  return { x: -width / 2 + first + place % columns * step, y: rowOf(die, dice, shape) + (columns === 6 ? 0 : (.5 - Math.floor(place / 3)) * step) }
}
export const dieAt = (die: number, dice: number, shape: Shape) => ({ x: -trays[shape].width / 2 + .72, y: rowOf(die, dice, shape) })
