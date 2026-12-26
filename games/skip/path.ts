// Where the stone touches the water. Positions are parts of the picture, so they hold on every screen.
import { along, mix } from '../../src/table/paint'

const near = { x: .77, y: .99 }, far = { x: .43, y: .665 }
/** Height of the far shoreline in the picture. */
export const shore = .62

/** The spot at a share of the way out. Equal steps on the water look smaller the further away they are. */
export function spot(share: number) {
  const depth = share / (share + (1 - share) * .42)
  return { x: mix(near.x, far.x, depth) + Math.sin(depth * Math.PI) * .05, y: mix(near.y, far.y, depth) }
}
/** How large things look at a height in the picture, 1 at the near end. */
export const size = (y: number) => (y - shore) / (near.y - shore)
/** Touches of a throw as shares of the way. The last one is where the stone sinks. */
export function touches(reach: number) {
  const end = mix(.1, 1, along(reach)), count = 2 + Math.round(along(reach) * 13), out: number[] = []
  // Each hop is a little shorter than the one before.
  const hops = Array.from({ length: count }, (_, i) => .86 ** i), sum = hops.reduce((a, b) => a + b, 0)
  let at = 0
  for (const hop of hops) out.push(at += hop / sum * end)
  out[count - 1] = end
  return out
}
/** Share of the way for a distance. */
export const share = (hundredths: number) => mix(.1, 1, along(hundredths))
/** The distance passed at a share of the way. */
export const passed = (at: number) => at <= .1 ? 100 : Math.floor(100 * 1000 ** ((at - .1) / .9) + 1e-6)
