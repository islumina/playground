// One camera for the painted table, the dice and their shadows. World: x right, y away, z up,
// in units of a die's equator radius. Screen units are measured on the plane through the origin.
export const elevation = 56 * Math.PI / 180
export const distance = 17
/** Direction to the main lamp. */
export const lamp = [-0.5, 0.42, 0.757] as const
export const table = { size: 24, radius: 3.75 } as const

const s = Math.sin(elevation), c = Math.cos(elevation)
export function project(x: number, y: number, z: number) {
  const k = distance / (distance + y * c - z * s)
  return { x: x * k, y: -(y * s + z * c) * k, k }
}
