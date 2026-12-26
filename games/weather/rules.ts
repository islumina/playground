// A wheel of forty equal fields with five kinds of weather. The rarer the weather, the more it pays.
import type { Rules } from '../../src/table/table'

export const fields = 40
/** How many fields each has, and what it pays in hundredths: exactly 0.99 * 40 / count. */
export const kinds = [
  { id: 'sun', count: 18, pays: 220 },
  { id: 'cloud', count: 11, pays: 360 },
  { id: 'rain', count: 6, pays: 660 },
  { id: 'wind', count: 3, pays: 1320 },
  { id: 'snow', count: 2, pays: 1980 },
] as const
/** The kinds clockwise around the rim, spread so that no two rare ones touch. */
export const rim = [...'4031020101020103102014010201030102010201'].map(Number)

export interface Bet { pick: number }
export interface Round { pick: number, stop: number, landed: boolean }
export type Move = { type: 'land' }

export const rules: Rules<Bet, Round, Move> = {
  id: 'weather',
  valid: ({ pick }) => Number.isInteger(pick) && pick >= 0 && pick < kinds.length,
  start: ({ pick }, draw) => ({ pick, stop: draw(fields), landed: false }),
  move: (round, move) => move.type === 'land' ? { ...round, landed: true } : null,
  paid: ({ landed, pick, stop }) => !landed ? null : rim[stop] === pick ? kinds[pick]!.pays : 0,
}
