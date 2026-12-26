import { newSeed } from './rng.ts'

export const bets = [20, 40, 100, 200, 500] as const
export const allowance = 10_000

export interface Past {
  round: number
  bet: number
  pay: number
  /** Only for a round of an earlier seed. */
  seed?: string
}
export interface Save {
  points: number
  bet: number
  game: string
  /** Decides the rounds to come, so the page only ever shows its hash. */
  seed: string
  /** The seed before this one. It is spent, so it can be shown. */
  spent?: string
  /** Next round number per game. */
  rounds: Record<string, number>
  past: Record<string, Past[]>
}

export const key = 'slots:save'
const hex = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const whole = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0

export function parseSave(text: string | null): Save | null {
  if (!text) return null
  try {
    const raw = JSON.parse(text) as Partial<Save> | null
    if (!raw || !whole(raw.points) || !bets.includes(raw.bet as never) || typeof raw.game !== 'string' ||
      !hex(raw.seed) || (raw.spent !== undefined && !hex(raw.spent)) || typeof raw.rounds !== 'object' || !raw.rounds ||
      !Object.values(raw.rounds).every(whole) || typeof raw.past !== 'object' || !raw.past ||
      !Object.values(raw.past).every(list => Array.isArray(list) && list.every(p => whole(p?.round) && whole(p.bet) && whole(p.pay) && (p.seed === undefined || hex(p.seed))))) return null
    return raw as Save
  } catch { return null }
}

type Slot = Pick<Storage, 'getItem' | 'setItem'>

/** A browser that blocks site data throws as soon as localStorage is read. */
export function browserStorage(): Slot | null {
  try { return localStorage } catch { return null }
}

/** A seed asked for is only for looking at rounds: nothing is saved. The seed in play is refused, it would show the rounds to come. */
export function createStore(storage: Slot | null, asked?: string) {
  let saved: Save | null = null
  try { saved = parseSave(storage?.getItem(key) ?? null) } catch { /* Private mode: play without saving. */ }
  const refused = asked !== undefined && asked === saved?.seed
  const seed = refused ? undefined : asked
  const save: Save = (!seed && saved) || { points: allowance, bet: 100, game: 'kiln', seed: seed ?? newSeed(), rounds: {}, past: {} }
  /** Another tab may have played since: take its points, rounds and history. The bet and the game stay with this tab. */
  function sync() {
    if (seed) return
    let other: Save | null = null
    try { other = parseSave(storage?.getItem(key) ?? null) } catch { /* This visit only. */ }
    if (other) Object.assign(save, { points: other.points, seed: other.seed, spent: other.spent, rounds: other.rounds, past: other.past })
  }
  const write = () => { if (!seed) try { storage?.setItem(key, JSON.stringify(save)) } catch { /* This visit only. */ } }
  return {
    save,
    refused,
    sync,
    set(part: Partial<Pick<Save, 'bet' | 'game'>>) { sync(); Object.assign(save, part); write() },
    /** Books a finished round in one go, before any of it is shown. A reload cannot change it. */
    book(game: string, round: number, bet: number, pay: number) {
      const won = pay * bet / 100
      if (!Number.isInteger(won)) throw new RangeError('A win must be a whole number of points')
      sync()
      if (round !== (save.rounds[game] ?? 0)) throw new RangeError('This round is not the next one')
      if (save.points < bet) throw new RangeError('Not enough points')
      save.points += won - bet
      save.rounds[game] = round + 1
      save.past[game] = [{ round, bet, pay }, ...save.past[game] ?? []].slice(0, 12)
      write()
      return won
    },
    /** Starts a new seed and gives up the old one, so its rounds can be checked against the hash. */
    renew() {
      if (seed) return
      sync()
      const spent = save.seed
      for (const [game, list] of Object.entries(save.past)) save.past[game] = list.map(p => ({ seed: spent, ...p }))
      Object.assign(save, { seed: newSeed(), spent, rounds: {} })
      write()
    },
    refill() { sync(); if (save.points < bets[0]) save.points = allowance; write() },
  }
}
