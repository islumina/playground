// Choose how far the stone should skip. It pays that distance when it gets there.
import { reach, top, type Rules } from '../../src/table/table'

/** Distances are hundredths: 200 pays 2.00. */
export const targets = [110, 120, 135, 150, 175, 200, 250, 300, 400, 500, 750, 1000, 1500, 2500, 5000, 10000, 25000, top] as const
export interface Bet { target: number }
export interface Round { target: number, reach: number, landed: boolean }
export type Move = { type: 'land' }

export const chance = (target: number) => Math.floor(99 * 2 ** 32 / target) / 2 ** 32

export const rules: Rules<Bet, Round, Move> = {
  id: 'skip',
  valid: ({ target }) => (targets as readonly number[]).includes(target),
  start: ({ target }, draw) => ({ target, reach: reach(draw), landed: false }),
  move: (round, move) => move.type === 'land' ? { ...round, landed: true } : null,
  paid: ({ landed, reach, target }) => !landed ? null : reach >= target ? target : 0,
}
