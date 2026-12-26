import { around, chance, crystal, crystals, days, digs, market, mean, orders, plots, resale, rigCost, survey, tests, upkeep } from './rules.ts'
import { begin, build, canBuild, canForge, canSell, dig, forge, offer, sell, upcoming } from './season.ts'

/** A way of working. It sees only what a player sees. */
export interface Policy {
  /** Where the first rig goes: the middle plot, the best test drill, or the best one with good neighbours. */
  first: 'middle' | 'test' | 'near'
  /** A rig has to earn back this many times its price. 0 buys whenever there is money. */
  payback: number
  /** Credits kept back when buying a rig. */
  reserve: number
  /** First day on which no rig is bought. */
  stop: number
  /** Lowest price ore is sold at, except in the last `late` days. */
  sellAt: number
  late: number
  /** Whether ore is kept back for the next order: never, always, or when the order pays more than waiting costs. */
  hold: 'never' | 'always' | 'weigh'
  /** Highest level wanted, tried before day `until`, with at least `crew` rigs, at a chance of at least `odds`. */
  forge: number
  until: number
  crew: number
  odds: number
  /** Upgrade before buying rigs. */
  drillFirst: boolean
}

/** The strongest policy found that ignores test drills, orders and the day's chance (math/balance.ts search). */
export const steady: Policy = { first: 'middle', payback: 1, reserve: 0, stop: 27, sellAt: 220, late: 1, hold: 'never', forge: 3, until: 18, crew: 0, odds: 0, drillFirst: true }
/** As strong as any policy found that uses them. */
export const reader: Policy = { ...steady, first: 'near', sellAt: 200, hold: 'weigh', forge: 8, until: 22, odds: 75, drillFirst: false }

/** Expected credits from one dig, crystals included. */
const perDig = mean / 100 + crystal / 100
/** What a day of waiting costs, as a share of the ore held back. */
const wait = .1

export function work(seed: number, p: Policy, finds = crystals) {
  const rates = survey(seed), prices = market(seed), book = orders(seed)
  const known = new Map(p.first === 'middle' ? [] : tests(seed).map(i => [i, rates[i]!]))
  let s = begin(seed)
  // Half a neighbour's weight pulls the guess towards the average plot.
  const guess = (i: number) => {
    const near = around[i]!.flatMap(j => known.get(j) ?? [])
    return known.get(i) ?? (near.length ? (near.reduce((a, b) => a + b) + 20) / (near.length + .5) : 38)
  }
  const best = (score: (i: number) => number) => plots.map((_, i) => i).filter(i => !s.rigs.includes(i)).reduce((a, i) => score(i) > score(a) + 1e-9 ? i : a)
  const place = (i: number) => { s = build(s, i); known.set(i, rates[i]!) }
  const daily = () => s.rigs.reduce((sum, i) => sum + digs(rates[i]!, s.level), 0)
  function keep(price: number) {
    const order = upcoming(s, book)
    if (!order || p.hold === 'never') return false
    if (p.hold === 'always') return true
    const left = order.day - s.day, short = Math.min(s.ore, order.size - daily() * left)
    return short > 0 && short * (order.price - price) > wait * left * s.ore * price
  }
  function upgrade() {
    if (s.level < p.forge && s.day < p.until && s.rigs.length >= p.crew && canForge(s) && chance(seed, s.day, s.level) >= p.odds) s = forge(s)
  }
  for (let day = 0; day < days; day++) {
    const price = prices[day]!, deal = offer(s, price, upcoming(s, book))
    if (!day) place(p.first === 'middle' ? 9 : best(p.first === 'test' ? guess : i => guess(i) + around[i]!.reduce((sum, j) => sum + guess(j), 0) / 12))
    if (canSell(s) && deal.order) s = sell(s, deal)
    if (canSell(s) && (price >= p.sellAt || days - day <= p.late) && !keep(price)) s = sell(s, { ore: s.ore, price, order: false })
    if (p.drillFirst) upgrade()
    while (day < p.stop && s.rigs.length < plots.length) {
      const plot = best(guess), cost = rigCost(s.rigs.length)
      const back = (days - day) * (digs(guess(plot), s.level) * perDig - upkeep) + resale(s.rigs.length + 1) - resale(s.rigs.length)
      if (!canBuild(s, plot) || s.credits - cost < p.reserve || back < cost * p.payback) break
      place(plot)
    }
    if (!p.drillFirst) upgrade()
    s = dig(s, rates, prices, finds)
  }
  return s
}
