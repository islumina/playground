import { expect, test } from '@playwright/test'
import { record } from '../../../src/core/replay'
import { guard, issues, open, pixels, sizes, state, step, visits } from '../../../games/e2e/page'
import { days, market, orders, plots, revenue, startCredits, tests } from '../rules'
import { createSim, type Input, type State } from '../sim'

guard()
const day: Input[] = [{ type: 'sell' }, { type: 'dig' }, { type: 'dawn' }]
const season: Input[] = [{ type: 'build', plot: 9 }, ...Array.from({ length: days }, (_, i): Input[] => [{ type: 'build', plot: i % 19 }, { type: 'forge' }, ...day]).flat()]

test('keyboard: start on a test drill, move, place, dig until dawn, sell, build next door, upgrade', async ({ page }) => {
  await open(page, 'mining')
  const from = plots[tests(42)[0]!]!, side = plots.findIndex(p => p.r === from.r && p.q === from.q + 1) >= 0 ? 1 : -1
  const beside = plots.findIndex(p => p.r === from.r && p.q === from.q + side)
  await page.keyboard.press(side > 0 ? 'ArrowRight' : 'ArrowLeft')
  await page.keyboard.press(' ')
  expect(await state<State>(page)).toMatchObject({ phase: 'open', rigs: [beside], credits: startCredits })
  await page.keyboard.press(' ')
  expect((await state<State>(page)).phase).toBe('digging')
  await expect.poll(async () => (await state<State>(page)).phase).toBe('open')
  expect((await state<State>(page)).day).toBe(1)
  await page.keyboard.press('s')
  await page.keyboard.press(side > 0 ? 'ArrowLeft' : 'ArrowRight')
  await page.keyboard.press('b')
  expect(await state<State>(page)).toMatchObject({ ore: 0, rigs: [beside, tests(42)[0]] })
  await page.keyboard.press('u')
  expect((await state<State>(page)).attempt).not.toBeNull()
})

test('while the rigs dig, the day and the price stay on the same page', async ({ page }) => {
  await open(page, 'mining', 'seed=42&test=1')
  const price = (day: number) => (market(42)[day]! / 100).toFixed(2)
  await step(page, [{ type: 'build', plot: 9 }])
  for (const day of [0, 1]) {
    for (const input of ['dig', 'dawn']) {
      await expect(page.locator('.day')).toContainText(`Day ${day + 1}`)
      await expect(page.locator('.market p')).toContainText(price(day))
      await step(page, [{ type: input }])
    }
  }
  expect(price(0)).not.toBe(price(1))
})

test('an order is announced, delivered on its day, then the rest is sold', async ({ page }) => {
  await open(page, 'mining', 'seed=42&test=1')
  const order = orders(42)[0]!, line = page.locator('.order')
  await expect(line).toContainText(`Order on day ${order.day + 1}: up to ${order.size} ore at ${(order.price / 100).toFixed(2)}`)
  await step(page, [{ type: 'build', plot: 9 }, ...Array.from({ length: order.day }, () => [{ type: 'dig' }, { type: 'dawn' }]).flat()])
  await expect(line).toContainText('Order today')
  const before = await state<State>(page), part = Math.min(before.ore, order.size)
  await page.getByRole('button', { name: 'Deliver ' + part }).click()
  expect(await state<State>(page)).toMatchObject({ ore: before.ore - part, credits: before.credits + revenue(part, order.price) })
  await expect(line).toContainText('Order on day')
})

test('a broken drill says so and the day is a repair', async ({ page }) => {
  await open(page, 'mining', 'seed=42&test=1')
  await step(page, [{ type: 'build', plot: 9 }])
  for (let day = 0; day < days - 1; day++) {
    await step(page, [{ type: 'sell' }, { type: 'forge' }])
    const { attempt } = await state<State>(page)
    if (attempt === 'broke' || attempt === 'slipped') {
      await expect(page.getByRole('button', { name: attempt === 'broke' ? 'Drill broke' : 'Broke, level lost' })).toBeDisabled()
      await page.getByRole('button', { name: 'Repair' }).click()
      expect(await state<State>(page)).toMatchObject({ haul: [], ore: 0 })
      return
    }
    await step(page, [{ type: 'dig' }, { type: 'dawn' }])
  }
  throw new Error('no failure on this seed')
})

test('pointer: tapping a plot chooses it, the buttons do the rest, digging can be skipped', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 'mining')
  // The top left plot of the field.
  await page.mouse.click(126, 232)
  await page.getByRole('button', { name: 'Place the first rig' }).click()
  expect((await state<State>(page)).rigs).toEqual([0])
  const go = page.locator('.go')
  await go.click()
  await expect(go).toHaveText('Skip')
  await go.click()
  expect(await state<State>(page)).toMatchObject({ phase: 'open', day: 1 })
  await page.getByRole('button', { name: 'Sell' }).click()
  expect((await state<State>(page)).ore).toBe(0)
  await page.getByRole('button', { name: 'How it works' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press(' ')
  await expect(page.getByRole('dialog')).toBeHidden()
  expect((await state<State>(page)).day).toBe(1)
})

test('a full season ends with the comparison and a new map', async ({ page }) => {
  await open(page, 'mining', 'seed=42&test=1')
  await step(page, season)
  const end = await state<State>(page)
  expect(end).toMatchObject({ phase: 'closed', day: days })
  await expect(page.locator('.result')).toContainText(end.credits.toLocaleString('en-GB'))
  await page.getByRole('button', { name: 'New season' }).click()
  expect(await state<State>(page)).toMatchObject({ phase: 'survey', seed: 43, credits: startCredits })
})

test('a seed replays to the same hash as in Node, and to the same pixels', async ({ page }) => {
  const tape = record(createSim(42), season), shots: string[] = []
  for (const seed of [42, 42, 43]) {
    await open(page, 'mining', `seed=${seed}&test=1`)
    await step(page, season.slice(0, 40))
    shots.push(await pixels(page))
    await step(page, season.slice(40))
    expect(await page.evaluate(() => window.__lab!.hash()) === tape.hash, 'seed ' + seed).toBe(seed === 42)
  }
  expect(shots[0] === shots[1]).toBe(true)
  expect(shots[0] === shots[2]).toBe(false)
})

for (const [width, height] of sizes) test(`fits ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height })
  await open(page, 'mining', 'seed=42&test=1')
  const parts = 'main button,.credits,.day,.market p,.market .chart,.order,.result p,.closed .chart'
  expect(await issues(page, parts)).toEqual([])
  await step(page, season.slice(0, 96))
  expect(await issues(page, parts)).toEqual([])
  await page.screenshot({ path: `artifacts/mining-${width}x${height}.png` })
  await step(page, season.slice(96))
  expect(await issues(page, parts)).toEqual([])
  await page.screenshot({ path: `artifacts/mining-end-${width}x${height}.png` })
})

test('prices on the buttons stay on one line, with many rigs too', async ({ page }) => {
  await open(page, 'mining', 'seed=7&test=1')
  const order = [9, 10, 5, 4, 14, 13, 8, 6, 15, 3, 12, 16, 11, 1]
  for (let day = 0; day < 24; day++) {
    await step(page, [{ type: 'sell' }, { type: 'sell' }, ...order.map(plot => ({ type: 'build', plot }))])
    if (day % 6 === 5) for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      expect(await page.locator('.works button').evaluateAll(list => list.filter(el => el.scrollWidth > el.clientWidth || el.clientHeight > 58).map(el => el.textContent)), `${width}x${height} day ${day}`).toEqual([])
    }
    await step(page, [{ type: 'dig' }, { type: 'dawn' }])
  }
  expect((await state<State>(page)).rigs.length).toBeGreaterThan(8)
})

test('leaving and returning ten times leaves nothing behind', async ({ page }) => {
  await visits(page, 'mining', async () => { await page.keyboard.press(' '); await page.keyboard.press(' ') })
})
