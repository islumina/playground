// Thirteen tide marks. Say whether the next one is higher or lower, carry on or take what you have.
import { top, type Rules } from '../../src/table/table'

export const marks = 13
/** Guesses in one round at most. 99 * 13^12 is still an exact number. */
export const most = 12
export type Side = 'higher' | 'lower'
export type Bet = Record<string, never>
export interface Round { cards: number[], ways: number, pays: number, end: 'kept' | 'missed' | null }
export type Move = { type: 'guess', side: Side } | { type: 'keep' }

/** Equal counts as a hit, except where the guess would then be certain. */
export function hits(card: number, side: Side, next: number) {
  if (side === 'higher') return card === 1 ? next > 1 : next >= card
  return card === marks ? next < marks : next <= card
}
/** How many of the thirteen marks win. */
export const wins = (card: number, side: Side) => {
  let n = 0
  for (let next = 1; next <= marks; next++) if (hits(card, side, next)) n++
  return n
}
/**
 * floor(0.99 * 13^k / (w1 * ... * wk)) in hundredths. The fair price of the whole run times 0.99,
 * so the house keeps 1% once per round, not once per guess. A guess worth more than the top is not
 * offered: cutting its price would make it a worse bet than the rest.
 */
export const price = (guesses: number, ways: number) => Math.floor(99 * marks ** guesses / ways)

/** What a guess would be worth, or null when it is not offered. */
export function offer({ cards, ways, end }: Round, side: Side) {
  const worth = price(cards.length, ways * wins(cards.at(-1)!, side))
  return end || cards.length > most || worth > top ? null : worth
}

export const rules: Rules<Bet, Round, Move> = {
  id: 'tide',
  valid: () => true,
  start: (_bet, draw) => ({ cards: [draw(marks) + 1], ways: 1, pays: 0, end: null }),
  move(round, move, draw) {
    const { cards, ways, pays } = round
    if (move.type === 'keep') return pays ? { ...round, end: 'kept' } : null
    if (move.type !== 'guess' || move.side !== 'higher' && move.side !== 'lower') return null
    const card = cards.at(-1)!, worth = offer(round, move.side)
    if (worth === null) return null
    const next = draw(marks) + 1, after = { ...round, cards: [...cards, next] }
    if (!hits(card, move.side, next)) return { ...after, end: 'missed' }
    const held: Round = { ...after, ways: ways * wins(card, move.side), pays: worth }
    return { ...held, end: offer(held, 'higher') || offer(held, 'lower') ? null : 'kept' }
  },
  paid: ({ end, pays }) => end === null ? null : end === 'kept' ? pays : 0,
}
