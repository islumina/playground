// The kite climbs until its line snaps. Bringing it in at a height pays that height.
import { reach, top, type Rules } from '../../src/table/table'

export type Bet = Record<string, never>
/** Heights are hundredths: 100 is the start, 1.00. */
export interface Round { ticks: number, lift: number, height: number, snap: number, end: 'home' | 'snapped' | null }
export type Move = { type: 'tick' } | { type: 'home' }

/** Millionths gained per tick at sixty ticks a second: twice as high every six seconds. */
const climb = 1925
/** The lowest height that pays. */
export const least = 101

export const rules: Rules<Bet, Round, Move> = {
  id: 'kite',
  valid: () => true,
  start: (_bet, draw) => ({ ticks: 0, lift: 1e6, height: 100, snap: reach(draw), end: null }),
  move(round, move) {
    if (move.type === 'home') return round.height < least ? null : { ...round, end: 'home' }
    if (move.type !== 'tick') return null
    const lift = round.lift + Math.floor(round.lift * climb / 1e6), height = Math.min(top, Math.floor(lift / 1e4))
    const next = { ...round, ticks: round.ticks + 1, lift, height }
    if (height > round.snap) return { ...next, height: round.snap, end: 'snapped' }
    return height === top ? { ...next, end: 'home' } : next
  },
  paid: ({ end, height }) => end === null ? null : end === 'home' ? height : 0,
}
