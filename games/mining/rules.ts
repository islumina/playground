import { createRng } from '../../src/core/rng.ts'

export const days = 30
export const startCredits = 1500
export const crystal = 100      // paid at once
export const crystalOdds = 100  // one dig in this many
export const upkeep = 10        // per rig and day
export const mean = 200         // ore price in hundredths of a credit
const pull = .8, shock = 70, floor = 60, ceiling = 340

/** Middle chance in percent to go from level i to i + 1. The rock moves it by up to `sway` either way every day. */
export const odds = [95, 90, 80, 65, 55, 45, 35, 25] as const
export const sway = 25
/** A failed upgrade always costs the day's digging, and from this level up also a level. */
export const slippery = 3
export const gain = 10          // percent more digs per level
export const forgeCost = (level: number) => 200 + 100 * level

export const rigCost = (owned: number) => owned ? Math.round(1000 * 1.15 ** (owned - 1) / 10) * 10 : 0
/** Rigs are sold back at half price when the season ends. */
export function resale(owned: number) {
  let sum = 0
  for (let i = 1; i < owned; i++) sum += rigCost(i)
  return Math.floor(sum / 2)
}

/** Axial coordinates of the 19 plots, row by row. */
export const plots = Array.from({ length: 5 }, (_, row) => {
  const r = row - 2, from = Math.max(-2, -r - 2), to = Math.min(2, -r + 2)
  return Array.from({ length: to - from + 1 }, (_, i) => ({ q: from + i, r }))
}).flat()
export const around = plots.map(a => plots.flatMap((b, i) => {
  const dq = a.q - b.q, dr = a.r - b.r
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) === 1 ? [i] : []
}))

/** Independent streams, so no choice can change the luck of another day, plot or attempt. */
const stream = (seed: number, kind: number, a = 0, b = 0) =>
  createRng(Math.imul(seed ^ kind * 0x9e3779b1, 0x85ebca6b) ^ Math.imul(a + 1, 0xc2b2ae35) ^ Math.imul(b + 1, 0x27d4eb2f))

/** Every map holds the same 19 yields, 22 to 58 digs a day. Neighbours tend to be alike. */
export function survey(seed: number): number[] {
  const rng = stream(seed, 1)
  const hills = Array.from({ length: 3 }, () => ({ x: rng.next() * 5 - 2.5, y: rng.next() * 5 - 2.5, w: rng.next() * 2 - .7 }))
  const height = plots.map(({ q, r }) => {
    const x = q + r / 2, y = r * .866
    return hills.reduce((sum, h) => sum + h.w * Math.exp(-((x - h.x) ** 2 + (y - h.y) ** 2) / 3), rng.next() * .16)
  })
  const order = plots.map((_, i) => i).sort((a, b) => height[a]! - height[b]!)
  const out = new Array<number>(plots.length)
  order.forEach((plot, rank) => { out[plot] = 22 + 2 * rank })
  return out
}

/** Miners dig by yesterday's price, so a high price is followed by a low one. */
export function market(seed: number): number[] {
  const rng = stream(seed, 2), out: number[] = []
  let price = mean + (rng.next() - .5) * 2 * shock
  for (let day = 0; day < days; day++) {
    out.push(Math.round(Math.min(ceiling, Math.max(floor, price))))
    price = mean - pull * (out[day]! - mean) + (rng.next() + rng.next() - 1) * shock
  }
  return out
}

/** Plots drilled before the season. Their yield is known from the start. */
export function tests(seed: number): number[] {
  const rng = stream(seed, 6), out: number[] = []
  while (out.length < 3) {
    const plot = Math.floor(rng.next() * plots.length)
    if (!out.includes(plot)) out.push(plot)
  }
  return out
}

/** Buyers who take up to `size` ore on one day, far above the market price. */
export interface Order { day: number, size: number, price: number }
export function orders(seed: number): Order[] {
  const rng = stream(seed, 5), round = (low: number, high: number) => Math.round((low + (high - low) * rng.next()) / 10) * 10
  return ([[80, 300], [300, 1200], [600, 2500]] as const).map(([low, high], i) => ({
    day: 6 + i * 8 + Math.floor(rng.next() * 6), size: round(low, high), price: round(400, 700),
  }))
}

export const digs = (rate: number, level: number) => Math.floor(rate * (100 + gain * level) / 100)

/** Finds after `count` digs. `each` receives the running total after every dig. */
export function crystals(seed: number, day: number, plot: number, count: number, each?: { [dig: number]: number }) {
  const rng = stream(seed, 3, day, plot)
  let found = 0
  for (let i = 1; i <= count; i++) {
    if (rng.next() * crystalOdds < 1) found++
    if (each) each[i] = found
  }
  return found
}

/** Chance in percent that an upgrade works today. */
export const chance = (seed: number, day: number, level: number) =>
  Math.min(95, Math.max(5, odds[level]! + Math.round((stream(seed, 7, day).next() * 2 - 1) * sway / 5) * 5))
export const forged = (seed: number, day: number, level: number) => stream(seed, 4, day).next() * 100 < chance(seed, day, level)
export const revenue = (ore: number, price: number) => Math.floor(ore * price / 100)
