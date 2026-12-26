// Forty lily pads. Choose up to eight, then ten fireflies settle, each on a pad of its own.
import type { Draw, Rules } from '../../src/table/table'

export const pads = 40
export const flies = 10
export const most = 8
/** pays[chosen][lit] in hundredths. The tests count every row exactly: none returns more than 99%. */
export const pays: readonly (readonly number[])[] = [
  [0],
  [0, 396],
  [0, 107, 1000],
  [0, 0, 502, 2500],
  [0, 0, 171, 1000, 10000],
  [0, 0, 0, 801, 2500, 30000],
  [0, 0, 0, 418, 1200, 6000, 100000],
  [0, 0, 0, 196, 800, 3000, 25000, 250000],
  [0, 0, 0, 0, 738, 2000, 10000, 100000, 1000000],
]
export interface Bet { picks: number[] }
export interface Round { picks: number[], lit: number[], landed: boolean }
export type Move = { type: 'land' }

export function settle(draw: Draw) {
  const left = Array.from({ length: pads }, (_, i) => i)
  return Array.from({ length: flies }, () => left.splice(draw(left.length), 1)[0]!)
}
export const hits = ({ picks, lit }: Round) => picks.filter(pad => lit.includes(pad)).length

export const rules: Rules<Bet, Round, Move> = {
  id: 'fireflies',
  valid: ({ picks }) => Array.isArray(picks) && picks.length > 0 && picks.length <= most && new Set(picks).size === picks.length &&
    picks.every(pad => Number.isInteger(pad) && pad >= 0 && pad < pads),
  start: ({ picks }, draw) => ({ picks, lit: settle(draw), landed: false }),
  move: (round, move) => move.type === 'land' ? { ...round, landed: true } : null,
  paid: round => round.landed ? pays[round.picks.length]![hits(round)]! : null,
}
