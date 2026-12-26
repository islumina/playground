import { expect, test, type Page } from '@playwright/test'
import { record } from '../../src/core/replay'
import { createTable, stakes, unit, type Input, type State } from '../../src/table/table'
import * as fireflies from '../fireflies/rules'
import * as kite from '../kite/rules'
import * as skip from '../skip/rules'
import * as tide from '../tide/rules'
import * as weather from '../weather/rules'
import { guard, issues, open, pixels, sizes, state, step, visits } from './page'

guard()

type Any = State<Record<string, unknown>>
const play = (bet: object, stake: number = 10) => ({ type: 'play', stake, bet })
const land = { type: 'land' }, picks = [3, 9, 14, 22, 30]
/** One full round of each game, and a bet that rarely wins. */
const games = {
  kite: { rules: kite.rules, start: 'Let it fly', round: [play({}), ...Array.from({ length: 90 }, () => ({ type: 'tick' })), { type: 'home' }, ...Array.from({ length: 4000 }, () => ({ type: 'tick' }))], lose: [play({}), ...Array.from({ length: 4000 }, () => ({ type: 'tick' }))] },
  skip: { rules: skip.rules, start: 'Throw', round: [play({ target: 200 }), land], lose: [play({ target: 100000 }), land] },
  tide: { rules: tide.rules, start: 'Deal', round: [play({}), { type: 'guess', side: 'higher' }, { type: 'keep' }], lose: [play({}), ...Array.from({ length: 12 }, () => ({ type: 'guess', side: 'lower' }))] },
  weather: { rules: weather.rules, start: 'Spin', round: [play({ pick: 0 }), land], lose: [play({ pick: 4 }), land] },
  fireflies: { rules: fireflies.rules, start: 'Release', round: [play({ picks }), land], lose: [play({ picks }), land] },
} as const
const names = Object.keys(games) as (keyof typeof games)[]
const settled = (page: Page, round: number) => page.waitForFunction(n => {
  const s = window.__lab!.state() as { round: number, phase: string }
  return s.round === n && s.phase !== 'playing'
}, round)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

for (const name of names) {
  const { rules, start, round, lose } = games[name]
  const parts = 'button,.balance,.stage,.note'

  test(`${name}: the same seed and inputs give the same hash as in Node, and the same picture`, async ({ page }) => {
    const inputs = Array.from({ length: 12 }, () => round).flat() as object[]
    const table = createTable(rules as unknown as typeof skip.rules, 42)
    const tape = record(table, inputs as Input<skip.Bet, skip.Move>[])
    const shots: string[] = []
    for (const seed of [42, 42, 43]) {
      await open(page, name, `seed=${seed}&test=1`)
      await step(page, inputs)
      expect(await page.evaluate(() => window.__lab!.hash()) === tape.hash, 'seed ' + seed).toBe(seed === 42)
      shots.push(await pixels(page))
    }
    expect(shots[0] === shots[1]).toBe(true)
    if (name !== 'kite') expect(shots[0] === shots[2]).toBe(false)
  })

  test(`${name}: losing everything offers a fresh start`, async ({ page }) => {
    await open(page, name, 'seed=7&test=1')
    await page.evaluate(([lose, stakes]) => {
      const lab = window.__lab!
      for (let i = 0; i < 3000 && lab.phase !== 'broke'; i++) {
        const stake = [...stakes].reverse().find(n => n * 100 <= (lab.state() as { balance: number }).balance)
        lab.step(lose.map(input => 'bet' in input ? { ...input, stake } : input))
      }
    }, [lose as readonly object[], stakes] as const)
    await button(page, 'Start again').click()
    expect(await state<Any>(page)).toMatchObject({ phase: 'ready', balance: 1000 * unit })
    await button(page, start).click()
    expect((await state<Any>(page)).phase).toBe('playing')
  })

  for (const [width, height] of sizes) for (const lang of ['en', 'zh']) {
    test(`${name}: fits ${width}x${height} in ${lang}, before, during and after a round`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await open(page, name, `seed=42&test=1&lang=${lang}`)
      const check = async (when: string) => expect((await issues(page, parts)).filter(text => !/overlaps/.test(text) || !/stage/.test(text)), when).toEqual([])
      await check('ready')
      await step(page, [play(round[0] && 'bet' in round[0] ? round[0].bet as object : {}, 500)])
      await check('playing')
      await step(page, round.slice(1))
      await check('ended')
      await page.screenshot({ path: `artifacts/tables/${name}-${width}x${height}-${lang}.png` })
    })
  }

  test(`${name}: leaving and returning ten times keeps one canvas and no running frames`, async ({ page }) => {
    await visits(page, name, () => page.keyboard.press(' '))
  })

  test(`${name}: help opens, says what comes back and stops the keys`, async ({ page }) => {
    await open(page, name)
    await button(page, 'How it works').click()
    await expect(page.getByRole('dialog')).toContainText('99%')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    expect(await state<Any>(page)).toMatchObject({ phase: 'ready', round: 0 })
    await expect(page.getByRole('group', { name: 'Stake' })).toContainText('10')
  })
}

test('kite: the round ends by itself, at the height where the line snaps', async ({ page }) => {
  await open(page, 'kite', 'seed=42')
  await page.keyboard.press(' ')
  const began = Date.now()
  await settled(page, 1)
  const { last, balance } = await state<State<kite.Round>>(page)
  expect(last).toMatchObject({ height: 164, snap: 164, end: 'snapped' })
  expect(balance).toBe(990 * unit)
  // 1.64 takes 261 ticks, a little over four seconds.
  expect(Date.now() - began).toBeGreaterThan(3500)
  await expect(page.locator('output')).toContainText('1.64×')
  // A press that comes just too late must not pay for another flight.
  await page.keyboard.press(' ')
  expect((await state<Any>(page)).round).toBe(1)
  await page.waitForTimeout(600)
  await page.keyboard.press(' ')
  expect((await state<Any>(page)).round).toBe(2)
})

test('kite: reading the rules stops the clock', async ({ page }) => {
  await open(page, 'kite', 'seed=42')
  await page.keyboard.press(' ')
  await button(page, 'How it works').click()
  const { ticks } = (await state<State<kite.Round>>(page)).last!
  await page.waitForTimeout(1500)
  expect((await state<State<kite.Round>>(page)).last!.ticks - ticks).toBeLessThan(3)
  await button(page, 'Close').click()
  await settled(page, 1)
  expect((await state<State<kite.Round>>(page)).last).toMatchObject({ ticks: 261, end: 'snapped' })
})

test('kite: bringing it in pays the height on the screen', async ({ page }) => {
  await open(page, 'kite', 'seed=42')
  await button(page, 'Let it fly').click()
  await expect(page.locator('output')).toContainText('1.2')
  await button(page, 'Bring it in').click()
  const { last, balance, payout } = await state<State<kite.Round>>(page)
  expect(last!.end).toBe('home')
  expect(payout).toBe(10 * last!.height)
  expect(balance).toBe(990 * unit + payout)
  await expect(page.locator('output')).toContainText((last!.height / 100).toFixed(2) + '×')
})

test('skip: keys set the target and the stake, and a second press ends the throw', async ({ page }) => {
  await open(page, 'skip', 'seed=42')
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowUp', ' ']) await page.keyboard.press(key)
  expect(await state<Any>(page)).toMatchObject({ phase: 'playing', stake: 25, last: { target: 250 } })
  await page.keyboard.press(' ')
  expect(await state<Any>(page)).toMatchObject({ phase: 'ready', round: 1, last: { reach: 164 }, payout: 0 })
  await expect(page.locator('output')).toContainText('1.64×')
})

test('skip: the stone lands by itself', async ({ page }) => {
  await open(page, 'skip', 'seed=42')
  await button(page, 'Throw').click()
  await settled(page, 1)
  await expect(page.locator('output')).toContainText('Too short')
})

test('tide: one press is one guess, however long the key is held', async ({ page }) => {
  await open(page, 'tide', 'seed=1')
  await page.keyboard.press(' ')
  const card = (await state<State<tide.Round>>(page)).last!.cards[0]!, key = card > 7 ? 'ArrowDown' : 'ArrowUp'
  for (let i = 0; i < 6; i++) await page.keyboard.down(key)
  await page.waitForTimeout(900)
  expect((await state<State<tide.Round>>(page)).last!.cards).toHaveLength(2)
  await page.keyboard.up(key)
})

test('tide: a key held from before the deal does not guess', async ({ page }) => {
  await open(page, 'tide', 'seed=42')
  await page.keyboard.down('ArrowUp')
  await page.keyboard.press(' ')
  for (let i = 0; i < 5; i++) await page.keyboard.down('ArrowUp')
  expect(await state<State<tide.Round>>(page)).toMatchObject({ phase: 'playing', stake: 25 })
  expect((await state<State<tide.Round>>(page)).last!.cards).toHaveLength(1)
  await page.keyboard.up('ArrowUp')
  await page.keyboard.press('ArrowUp')
  expect((await state<State<tide.Round>>(page)).last!.cards).toHaveLength(2)
})

test('tide: a key held through a wrong guess leaves the stake alone', async ({ page }) => {
  await open(page, 'tide', 'seed=1')
  for (let round = 0; round < 30; round++) {
    if ((await state<Any>(page)).phase !== 'playing') await page.keyboard.press(' ')
    for (let i = 0; i < 6; i++) await page.keyboard.down('ArrowUp')
    await page.keyboard.up('ArrowUp')
    if ((await state<Any>(page)).phase === 'playing') continue
    await expect(page.getByRole('group', { name: 'Stake' })).toContainText('10')
    await page.keyboard.press('ArrowUp')
    await expect(page.getByRole('group', { name: 'Stake' })).toContainText('25')
    return
  }
  throw Error('No guess was wrong.')
})

test('reduced motion: nothing moves while the table waits, and rounds still end', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const name of names) {
    await open(page, name, 'seed=42')
    const before = await pixels(page)
    await page.waitForTimeout(300)
    expect(await pixels(page) === before, name).toBe(true)
    if (name === 'tide') continue
    await button(page, games[name].start).click()
    await settled(page, 1)
    const after = await pixels(page)
    await page.waitForTimeout(300)
    expect(await pixels(page) === after, name + ' after a round').toBe(true)
  }
})

test('tide: the buttons show the price, and taking pays it', async ({ page }) => {
  await open(page, 'tide', 'seed=1')
  for (let round = 1; round < 30; round++) {
    await button(page, 'Deal').click()
    const { cards } = (await state<State<tide.Round>>(page)).last!, side = tide.wins(cards[0]!, 'higher') > 6 ? 'higher' : 'lower'
    const pays = tide.price(1, tide.wins(cards[0]!, side)), choice = page.getByRole('button', { name: side === 'higher' ? /^Higher.*×/ : /^Lower.*×/ })
    await expect(choice).toContainText((pays / 100).toFixed(2) + '×')
    const { balance } = await state<Any>(page)
    await choice.click()
    if ((await state<Any>(page)).phase !== 'playing') continue
    await page.getByRole('button', { name: /^Take/ }).click()
    expect(await state<Any>(page)).toMatchObject({ phase: 'ready', payout: 10 * pays, balance: balance + 10 * pays })
    return
  }
  throw Error('No guess was right.')
})

test('weather: the wheel stays in its place and stops on the drawn field', async ({ page }) => {
  await open(page, 'weather', 'seed=42')
  // The rim is the darkest thing on the wall. Its outline must not move while the wheel turns.
  const outline = async () => {
    const shot = (await page.locator('.stage').screenshot()).toString('base64')
    return page.evaluate(async src => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + src
      await image.decode()
      const canvas = new OffscreenCanvas(image.width, image.height), pen = canvas.getContext('2d')!
      pen.drawImage(image, 0, 0)
      const row = pen.getImageData(0, Math.round(image.height * .53), image.width, 1).data
      const dark = Array.from({ length: image.width }, (_, x) => x).filter(x => row[x * 4]! + row[x * 4 + 1]! + row[x * 4 + 2]! < 260)
      return [dark[0]!, dark.at(-1)!, image.width] as const
    }, shot)
  }
  const [left, right, width] = await outline()
  expect(Math.abs((left + right) / 2 - width / 2)).toBeLessThan(12)
  await button(page, 'Spin').click()
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(500)
    const now = await outline()
    expect(Math.abs(now[0] - left)).toBeLessThan(10)
    expect(Math.abs(now[1] - right)).toBeLessThan(10)
  }
  await settled(page, 1)
  const { last } = await state<State<weather.Round>>(page)
  await expect(page.locator('output')).toContainText(['Sun', 'Cloud', 'Rain', 'Wind', 'Snow'][weather.rim[last!.stop]!]!)
})

test('weather: keys go round the five choices', async ({ page }) => {
  await open(page, 'weather', 'seed=42')
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('button', { name: /^Snow/ })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: /^Sun/ })).toHaveAttribute('aria-pressed', 'true')
})

test('fireflies: choose by pointer and by keys, never more than eight', async ({ page }) => {
  await open(page, 'fireflies', 'seed=42')
  await button(page, 'Clear').click()
  await expect(button(page, 'Choose pads')).toBeDisabled()
  await page.keyboard.press(' ')
  expect((await state<Any>(page)).round).toBe(0)
  for (const pad of [1, 8, 40]) await button(page, 'Pad ' + pad).click()
  for (const key of ['ArrowRight', 'ArrowRight', 'f']) await page.keyboard.press(key)
  for (const pad of [10, 20, 30, 33]) await button(page, 'Pad ' + pad).click()
  await expect(button(page, 'Pad 12')).toBeDisabled()
  await button(page, 'Release').click()
  await settled(page, 1)
  const { last, payout } = await state<State<fireflies.Round>>(page)
  expect(last!.picks).toEqual([0, 1, 7, 9, 19, 29, 32, 39])
  expect(payout).toBe(10 * fireflies.pays[8]![fireflies.hits(last!)]!)
})

test.describe('without the backdrop', () => {
  test('the page says that the game could not start, and leads back', async ({ browser }) => {
    const page = await browser.newPage()
    await page.route(/sky.*webp/, route => route.abort())
    await page.goto('/games/kite/index.html')
    await expect(page.getByText('Could not start the game')).toBeVisible()
    await expect(page.locator('main')).toHaveCSS('opacity', '1')
    await expect(button(page, 'Let it fly')).toBeDisabled()
    await page.close()
  })
})
