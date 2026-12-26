import * as rules from './rules.ts'
import { crystal, days, digs, forgeCost, forged, market, orders, plots, resale, revenue, rigCost, slippery, startCredits, survey, upkeep, type Order } from './rules.ts'

export interface Haul { plot: number, ore: number, crystals: number }
export interface Season {
  seed: number
  day: number
  credits: number
  ore: number
  /** Plots with a rig, in the order they were built. */
  rigs: number[]
  level: number
  /** Outcome of today's attempt on the drill head. */
  attempt: 'up' | 'broke' | 'slipped' | null
  /** Today's order has been served. */
  served: boolean
  haul: Haul[]
  /** Worth at the close of every day so far. */
  worth: number[]
}

export const begin = (seed: number): Season =>
  ({ seed: seed >>> 0, day: 0, credits: startCredits, ore: 0, rigs: [], level: 0, attempt: null, served: false, haul: [], worth: [] })

export const canBuild = (s: Season, plot: number) =>
  Number.isInteger(plot) && plot >= 0 && plot < plots.length && !s.rigs.includes(plot) && s.credits >= rigCost(s.rigs.length)
export const build = (s: Season, plot: number): Season =>
  ({ ...s, credits: s.credits - rigCost(s.rigs.length), rigs: [...s.rigs, plot] })

/** The order to be served today, or else the next one. */
export const upcoming = (s: Season, all: readonly Order[] = orders(s.seed)) => all.find(o => o.day > s.day || o.day === s.day && !s.served)
/** What a press on Sell hands over: today's order first, then the rest at the market price. */
export function offer(s: Season, price = market(s.seed)[s.day]!, order = upcoming(s)) {
  const today = order?.day === s.day
  return { ore: today ? Math.min(s.ore, order.size) : s.ore, price: today ? order.price : price, order: today }
}
export const canSell = (s: Season) => s.ore > 0
export function sell(s: Season, deal = offer(s)): Season {
  return { ...s, credits: s.credits + revenue(deal.ore, deal.price), ore: s.ore - deal.ore, served: s.served || deal.order }
}

export const canForge = (s: Season) => !s.attempt && s.level < rules.odds.length && s.credits >= forgeCost(s.level)
export function forge(s: Season): Season {
  const attempt = forged(s.seed, s.day, s.level) ? 'up' : s.level >= slippery ? 'slipped' : 'broke'
  return { ...s, credits: s.credits - forgeCost(s.level), attempt, level: s.level + (attempt === 'up' ? 1 : attempt === 'slipped' ? -1 : 0) }
}
/** A broken drill head stands still until tomorrow. */
export const idle = (s: Season) => s.attempt === 'broke' || s.attempt === 'slipped'

/** Works every rig for a day. The last day also sells what is left and the rigs. */
export function dig(s: Season, rates = survey(s.seed), prices = market(s.seed), crystals = rules.crystals): Season {
  const haul = idle(s) ? [] : s.rigs.map(plot => {
    const ore = digs(rates[plot]!, s.level)
    return { plot, ore, crystals: crystals(s.seed, s.day, plot, ore) }
  })
  const found = haul.reduce((sum, h) => sum + h.crystals, 0)
  const ore = s.ore + haul.reduce((sum, h) => sum + h.ore, 0)
  const credits = s.credits + found * crystal - upkeep * s.rigs.length
  const worth = credits + revenue(ore, prices[s.day]!) + resale(s.rigs.length)
  const next = { ...s, day: s.day + 1, attempt: null, served: false, haul, worth: [...s.worth, worth] }
  return next.day === days ? { ...next, credits: worth, ore: 0 } : { ...next, credits, ore }
}
