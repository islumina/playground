// One result, 0 to 99, equally likely. "Over t" wins on t..99, "under t" on 0..t-1.
// Everything is an integer: pays are hundredths, balances are hundredths of a point,
// stakes are whole points, so stake * pays is already exact and is never rounded.
export const ticks = 100
export const unit = 100
export const rtp = { num: 99, den: 100 }
export const stakes = [1, 5, 10, 25, 50, 100, 250, 500] as const
export const bankroll = 1000 * unit

export type Side = 'over' | 'under'
export interface Bet { side: Side, line: number, stake: number }

/** floor(rtp / p) in hundredths, where p = winners / ticks. */
export function pays(winners: number) {
  return Math.floor(rtp.num * ticks * unit / (rtp.den * winners))
}

export const winners = (side: Side, line: number) => side === 'over' ? ticks - line : line
export const wins = (side: Side, line: number, result: number) => side === 'over' ? result >= line : result < line

// A win must return more than the stake.
export const most = Array.from({ length: ticks - 1 }, (_, i) => i + 1).findLast(n => pays(n) > unit)!
export const lines = {
  over: { min: ticks - most, max: ticks - 1 },
  under: { min: 1, max: most },
} as const

export function valid({ side, line, stake }: Bet) {
  return Object.hasOwn(lines, side) && Number.isInteger(line) && line >= lines[side].min && line <= lines[side].max &&
    (stakes as readonly number[]).includes(stake)
}

const limit = Math.floor(2 ** 32 / ticks) * ticks
/** Unbiased 0..ticks-1 from 32-bit draws: values past the last full block are drawn again. */
export function draw(next: () => number) {
  let u = next()
  while (u >= limit) u = next()
  return u % ticks
}
