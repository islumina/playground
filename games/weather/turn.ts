// The wheel turns about its own centre. Angles are clockwise and the pointer stands at the top.
import { clamp } from '../../src/table/paint'
import { fields } from './rules'

export const field = Math.PI * 2 / fields
/** Field i is painted centred on this angle from the top. */
export const centre = (i: number) => i * field
/** The field under the pointer when the wheel is turned by an angle. */
export const under = (turn: number) => ((Math.round(-turn / field) % fields) + fields) % fields

/** Where a spin ends: at least four full turns on, with `lean` from -1 to 1 across the field. */
export function goal(from: number, stop: number, lean: number) {
  const least = from + Math.PI * 8, rest = -centre(stop) + lean * field * .38
  return rest + Math.ceil((least - rest) / (Math.PI * 2)) * Math.PI * 2
}
export const seconds = 5.2
/** Speeds up for a moment, then runs down slowly. From 0 to 1, never backwards. */
export function ease(t: number) {
  t = clamp(t)
  // Speed rises straight up to 1 at `a`, then falls as a square. The shares are the areas under it.
  const a = .08, rise = a / 2, fall = (1 - a) / 3
  return (t < a ? t * t / a / 2 : rise + fall * (1 - ((1 - t) / (1 - a)) ** 3)) / (rise + fall)
}
