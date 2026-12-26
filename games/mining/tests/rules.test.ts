import { expect, test } from 'vitest'
import { record } from '../../../src/core/replay'
import balance from '../math/balance.json'
import { reader, steady, work, type Policy } from '../foreman'
import { around, chance, crystal, crystalOdds, crystals, days, digs, forgeCost, forged, market, mean, odds, orders, plots, resale, revenue, rigCost, slippery, startCredits, survey, sway, tests, upkeep } from '../rules'
import { begin, build, canBuild, canForge, dig, forge, idle, offer, sell, upcoming } from '../season'
import { createSim, type Input } from '../sim'

test('nineteen plots in a hexagon, neighbours agree', () => {
  expect(plots).toHaveLength(19)
  expect(around.map(n => n.length).sort((a, b) => a - b)).toEqual([...Array(6).fill(3), ...Array(6).fill(4), ...Array(7).fill(6)])
  around.forEach((near, i) => near.forEach(j => expect(around[j]).toContain(i)))
})

test('every map holds the same yields, and neighbours are alike', () => {
  let near = 0, far = 0, n = 0, m = 0
  for (let seed = 0; seed < 300; seed++) {
    const map = survey(seed)
    expect([...map].sort((a, b) => a - b)).toEqual(Array.from({ length: 19 }, (_, i) => 22 + 2 * i))
    map.forEach((a, i) => map.forEach((b, j) => {
      if (i >= j) return
      if (around[i]!.includes(j)) { near += Math.abs(a - b); n++ } else { far += Math.abs(a - b); m++ }
    }))
  }
  expect(near / n).toBeLessThan(.7 * far / m)
})

test('prices stay in range, average near two credits and swing back', () => {
  let sum = 0, n = 0, product = 0, square = 0
  for (let seed = 0; seed < 2000; seed++) {
    const p = market(seed)
    expect(p).toHaveLength(days)
    p.forEach((v, i) => {
      expect(v).toBeGreaterThanOrEqual(60); expect(v).toBeLessThanOrEqual(340)
      sum += v; n++
      if (i) { product += (v - mean) * (p[i - 1]! - mean); square += (p[i - 1]! - mean) ** 2 }
    })
  }
  expect(Math.abs(sum / n - mean)).toBeLessThan(2)
  expect(product / square).toBeLessThan(-.7)
  expect(product / square).toBeGreaterThan(-.85)
})

test('finds and upgrades happen as often as stated', () => {
  let found = 0, tries = 0
  for (let seed = 0; seed < 400; seed++) for (let plot = 0; plot < 19; plot++) { found += crystals(seed, seed % days, plot, 100); tries += 100 }
  const p = found / tries
  expect(Math.abs(p - .01)).toBeLessThan(4 * Math.sqrt(.01 * .99 / tries))
  odds.forEach((percent, level) => {
    let up = 0
    let stated = 0, low = 100, high = 0
    for (let seed = 0; seed < 20_000; seed++) {
      const today = chance(seed, seed % days, level)
      up += Number(forged(seed, seed % days, level)); stated += today; low = Math.min(low, today); high = Math.max(high, today)
    }
    expect(Math.abs(up - stated / 100) / 20_000, 'level ' + level).toBeLessThan(4 * Math.sqrt(.25 / 20_000))
    expect([low, high]).toEqual([Math.max(5, percent - sway), Math.min(95, percent + sway)])
  })
})

test('costs: 15% steps, half back', () => {
  expect([0, 1, 2, 3].map(rigCost)).toEqual([0, 1000, 1150, 1320])
  expect(resale(3)).toBe((1000 + 1150) / 2)
  expect([0, 3].map(forgeCost)).toEqual([200, 500])
  expect(digs(40, 3)).toBe(52)
})

test('a day by hand', () => {
  let s = build(begin(42), 9)
  expect(s.credits).toBe(startCredits)
  const ore = survey(42)[9]!, found = crystals(42, 0, 9, ore)
  s = dig(s)
  expect(s).toMatchObject({ day: 1, ore, credits: startCredits + found * crystal - upkeep })
  const sold = sell(s)
  expect(sold.credits).toBe(s.credits + revenue(ore, market(42)[1]!))
  expect(sold.ore).toBe(0)
})

test('test drills and orders are laid out as stated', () => {
  const middle = { tested: 0 }
  for (let seed = 0; seed < 500; seed++) {
    const drilled = tests(seed), book = orders(seed)
    expect(new Set(drilled).size).toBe(3)
    for (const plot of drilled) expect(plots[plot]).toBeDefined()
    middle.tested += Number(drilled.includes(9))
    book.forEach((o, i) => {
      expect(o.day).toBeGreaterThanOrEqual(6 + i * 8); expect(o.day).toBeLessThan(12 + i * 8); expect(o.day).toBeLessThan(days)
      expect(o.price).toBeGreaterThanOrEqual(400); expect(o.price).toBeLessThanOrEqual(700)
    })
  }
  expect(Math.abs(middle.tested / 500 - 3 / 19)).toBeLessThan(.07)
})

test('an order is served first and once, the rest goes at the market price', () => {
  const order = orders(42)[0]!, price = market(42)[order.day]!
  const s = { ...build(begin(42), 9), day: order.day, ore: order.size + 50 }
  expect(offer({ ...s, day: order.day - 1 }).order).toBe(false)
  expect(offer(s)).toEqual({ ore: order.size, price: order.price, order: true })
  const served = sell(s)
  expect(served).toMatchObject({ ore: 50, credits: s.credits + revenue(order.size, order.price), served: true })
  expect(upcoming(served)).toEqual(orders(42)[1])
  expect(sell(served)).toMatchObject({ ore: 0, credits: served.credits + revenue(50, price) })
  // Too little ore still counts, and a missed order is gone the next day.
  expect(offer({ ...s, ore: 10 })).toEqual({ ore: 10, price: order.price, order: true })
  expect(upcoming(dig(s))).toEqual(orders(42)[1])
})

test('a failure stops the digging for a day, and costs a level only from the slippery one up', () => {
  const seen = new Set<string>()
  for (let seed = 0; seed < 200; seed++) for (const level of [0, slippery - 1, slippery, 7]) {
    const s = { ...build(begin(seed), 9), level, credits: 9999 }, after = forge(s)
    seen.add(level + after.attempt!)
    expect(after.level - level).toBe(after.attempt === 'up' ? 1 : level >= slippery ? -1 : 0)
    expect(idle(after)).toBe(after.attempt !== 'up')
    expect(canForge(after)).toBe(false)
    const next = dig(after)
    expect(next.ore > 0).toBe(!idle(after))
    if (idle(after)) expect(next.credits).toBe(after.credits - upkeep)
    expect(idle(next)).toBe(false)
  }
  for (const what of ['0up', '0broke', '2broke', '3up', '3slipped', '7slipped']) expect(seen).toContain(what)
})

test('refuses what cannot be paid for or is already taken', () => {
  const s = build(begin(1), 3)
  expect(canBuild(s, 3)).toBe(false)
  for (const plot of [-1, 19, 1.5, NaN]) expect(canBuild(s, plot)).toBe(false)
  expect(canBuild({ ...s, credits: 999 }, 4)).toBe(false)
  const sim = createSim(1)
  for (const input of [{ type: 'dig' }, { type: 'sell' }, { type: 'forge' }, { type: 'dawn' }, { type: 'again', seed: 2 }] as Input[]) {
    const before = sim.state()
    sim.step(input)
    expect(sim.events(), input.type).toEqual([])
    expect(sim.state()).toEqual(before)
  }
})

test('a season ends after thirty days, sells everything and replays exactly', () => {
  const day: Input[] = [{ type: 'sell' }, { type: 'dig' }, { type: 'dawn' }]
  const inputs: Input[] = [{ type: 'build', plot: 9 }, ...Array.from({ length: days }, (_, i): Input[] => i === 5 ? [{ type: 'build', plot: 10 }, ...day] : day).flat()]
  const a = createSim(42), first = record(a, inputs)
  expect(a.state()).toMatchObject({ phase: 'closed', day: days, ore: 0 })
  expect(a.state().credits).toBe(a.state().worth.at(-1))
  expect(record(createSim(42), inputs)).toEqual(first)
  expect(record(createSim(43), inputs).hash).not.toBe(first.hash)
})

test('crystals are a third of what a dig is worth, as the help says', () => {
  expect(crystal / crystalOdds / (crystal / crystalOdds + mean / 100)).toBeCloseTo(1 / 3)
})

test('no decision has an answer that is always right', () => {
  expect(balance.foreman).toEqual(steady)
  expect(balance.reader).toEqual(reader)
  const worth = (p: Policy) => Array.from({ length: 300 }, (_, i) => work(i + 1, p).credits), average = (list: number[]) => list.reduce((a, b) => a + b) / list.length
  const read = worth(reader), foreman = worth(steady)
  expect(Math.abs(average(read) - balance.table['reads test drills, orders and odds'].mean)).toBeLessThan(2500)
  expect(average(read)).toBeGreaterThan(1.12 * average(foreman))
  // Each of these is one fixed answer to one question, with everything else left as it was.
  for (const [change, most] of [[{ first: 'middle' }, .95], [{ hold: 'never' }, .98], [{ hold: 'always' }, .85], [{ odds: 0 }, .8], [{ forge: 0 }, .9], [{ sellAt: 60 }, .95], [{ stop: 11 }, .9], [{ stop: 30, payback: 0 }, .9]] as [Partial<Policy>, number][]) {
    expect(average(worth({ ...reader, ...change })) / average(read), JSON.stringify(change)).toBeLessThan(most)
  }
}, 60_000)
