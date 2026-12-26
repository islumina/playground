import { expect, test as base, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { playRound } from '../src/core/engine.ts'
import { maths, type GameName } from '../src/games/math.ts'

const seed = '2a'.padStart(64, '0')
const names = Object.keys(maths) as GameName[]
/** Rounds of the fixed seed that show the feature of each game. */
const features: Record<GameName, number> = { kiln: 14998, orchard: 1486, fox: 14501 }

interface Hook { session: { phase(): string, step(ms: number): void }, store: { save: { points: number } } }
const test = base.extend<{ quiet: undefined }>({
  quiet: [async ({ page }, use) => {
    const log: string[] = []
    page.on('pageerror', error => log.push(error.message))
    page.on('console', message => { if (message.type() === 'error') log.push(message.text()) })
    await use(undefined)
    expect(log).toEqual([])
  }, { auto: true }],
})

const phase = (page: Page) => page.evaluate(() => (Reflect.get(window, '__slots') as Hook | undefined)?.session.phase())
const idle = (page: Page) => expect.poll(() => phase(page), { timeout: 30_000 }).toBe('idle')
async function open(page: Page, query: string) {
  await page.goto('/games/slots/?lang=zh&' + query)
  await idle(page)
}
/** Moves the held clock until the round is over. */
async function finish(page: Page) {
  await page.evaluate(async () => {
    const { session } = Reflect.get(window, '__slots') as Hook
    for (let i = 0; i < 4000 && session.phase() === 'playing'; i++) {
      session.step(200)
      await new Promise(done => setTimeout(done, 0))
    }
  })
  expect(await phase(page)).toBe('idle')
}
const shown = async (page: Page, part: string) => Number((await page.locator(part).innerText()).replaceAll(',', ''))

for (const name of names) {
  test(`${name}: the page shows what the engine decided`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const round = features[name]
    await open(page, `test=1&game=${name}&round=${round}&seed=${seed}`)
    const { pay } = playRound(maths[name], seed, round)
    await page.locator('.spin').click()
    expect(await shown(page, '.points b')).toBe(9900)
    await finish(page)
    expect(await shown(page, '.won strong')).toBe(pay)
    expect(await shown(page, '.points b')).toBe(9900 + pay)
    // Nothing beside the total that looks like it still has to be multiplied.
    await expect(page.locator('.won')).not.toContainText('×')
    // The same round again from the history: same pay, no change in points.
    await page.getByRole('button', { name: '賠率' }).click()
    await page.getByRole('button', { name: `重播 ${round}` }).click()
    expect(await phase(page)).toBe('playing')
    await expect(page.locator('.won')).toContainText(`重播 #${round}`)
    await finish(page)
    await expect(page.locator('.won')).toContainText(`重播 #${round}`)
    expect(await shown(page, '.won strong')).toBe(pay)
    expect(await shown(page, '.points b')).toBe(9900 + pay)
  })
}

test('the scene is drawn and moves', async ({ page }) => {
  await open(page, `test=1&seed=${seed}`)
  const before = await page.screenshot()
  await page.locator('.spin').click()
  await page.evaluate(() => { (Reflect.get(window, '__slots') as Hook).session.step(500) })
  expect((await page.screenshot()).equals(before)).toBe(false)
})

for (const [width, height] of [[390, 844], [360, 640], [844, 390], [667, 375], [1280, 800], [820, 1180]] as const) {
  test(`controls fit ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    for (const name of names) {
      await open(page, `test=1&game=${name}&seed=${seed}`)
      const problems = await page.evaluate(() => {
        const found: string[] = []
        const boxes = [...document.querySelectorAll('button, .points, .table')].map(el => ({ el, r: el.getBoundingClientRect() }))
        for (const { el, r } of boxes) {
          const label = el.getAttribute('aria-label') ?? el.textContent.trim()
          if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) found.push(label + ' leaves the screen')
          if (el.matches('button') && (r.width < 44 || r.height < 44)) found.push(label + ' is too small')
          for (const other of boxes) if (other.el !== el && r.left < other.r.right - 1 && r.right > other.r.left + 1 && r.top < other.r.bottom - 1 && r.bottom > other.r.top + 1) found.push(label + ' overlaps ' + (other.el.getAttribute('aria-label') ?? other.el.className))
        }
        const table = document.querySelector('.table')!.getBoundingClientRect()
        if (Math.min(table.width, table.height) < 270) found.push('board only gets ' + [table.width, table.height].map(Math.round).join('×'))
        return found
      })
      expect(problems, name).toEqual([])
      await page.screenshot({ path: `artifacts/shots/${name}-${width}x${height}.png` })
    }
  })
}

test('live play by keyboard and by touch, switching games, points kept over a reload', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: 'zh-TW' })
  await open(page, '')
  await page.keyboard.press('ArrowDown')
  expect(await shown(page, '.bet b')).toBe(40)
  await page.keyboard.press('Space')
  await expect.poll(() => phase(page)).toBe('playing')
  await page.keyboard.press('Space')
  await idle(page)
  await page.getByRole('button', { name: '雪狐' }).tap()
  await idle(page)
  await page.locator('.spin').tap()
  await expect.poll(() => phase(page)).toBe('playing')
  await page.locator('.spin').tap()
  await idle(page)
  const points = await shown(page, '.points b')
  await page.reload()
  await idle(page)
  expect(await shown(page, '.points b')).toBe(points)
  await expect(page.locator('.tab.on')).toHaveText('雪狐')
  await page.close()
})

const save = (page: Page, value: object) => page.addInitScript(([seed, value]) => {
  if (!localStorage.getItem('slots:save')) localStorage.setItem('slots:save', JSON.stringify({ points: 10000, bet: 100, game: 'kiln', seed, rounds: {}, past: {}, ...value as object }))
}, [seed, value] as const)

test('two tabs play on from each other', async ({ page, context }) => {
  await save(page, {})
  await open(page, 'test=1')
  const other = await context.newPage()
  await open(other, 'test=1')
  for (let i = 0; i < 2; i++) { await page.locator('.spin').click(); await finish(page) }
  const points = await shown(page, '.points b')
  await expect.poll(() => shown(other, '.points b')).toBe(points)
  await other.locator('.spin').click()
  await finish(other)
  await other.reload()
  await idle(other)
  expect(await shown(other, '.points b')).toBe(points - 100 + playRound(maths.kiln, seed, 2).pay)
  await other.getByRole('button', { name: '賠率' }).click()
  await expect(other.locator('li')).toHaveCount(3)
})

base('a game that does not load leaves the others open', async ({ page }) => {
  await save(page, {})
  await open(page, 'test=1')
  await page.route('**/assets/*.webp', route => route.abort())
  await page.getByRole('button', { name: '雪狐' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.locator('.spin')).toBeDisabled()
  await page.unroute('**/assets/*.webp')
  // Refreshing goes back to the last game that opened.
  await page.reload()
  await idle(page)
  await expect(page.locator('.tab.on')).toHaveText('柴窯')
  // Without a refresh, another game or a second try works too.
  await page.route('**/assets/*.webp', route => route.abort())
  await page.getByRole('button', { name: '雪狐' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.unroute('**/assets/*.webp')
  await page.getByRole('button', { name: '柴窯' }).click()
  await idle(page)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByRole('button', { name: '雪狐' }).click()
  await idle(page)
  await page.locator('.spin').click()
  expect(await phase(page)).toBe('playing')
})

test('a bet above the points comes down at once and says so', async ({ page }) => {
  await save(page, { points: 150, bet: 500 })
  await open(page, 'test=1')
  await page.locator('.spin').click()
  expect(await shown(page, '.bet b')).toBe(100)
  await expect(page.locator('.won')).toHaveText('點數不夠，押注改為 100')
  await page.locator('.spin').click()
  expect(await shown(page, '.points b')).toBe(50)
})

test('a seed in the address is marked as not saved, and a bad address does no harm', async ({ page }) => {
  await open(page, `test=1&round=1e300&seed=${seed.toUpperCase()}`)
  await expect(page.locator('.points')).toContainText('不存檔')
  await page.locator('.spin').click()
  expect(await phase(page)).toBe('playing')
  await save(page, { rounds: { kiln: 4 } })
  await open(page, 'test=1&round=9&seed=nonsense')
  await expect(page.locator('.won')).toContainText('seed 格式不對')
  await expect(page.locator('.points')).not.toContainText('不存檔')
  await page.locator('.spin').click()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('slots:save')!).rounds.kiln)).toBe(5)
})

test('only the hash of the seed in play shows, and a new seed gives up the old one', async ({ page }) => {
  await save(page, {})
  await open(page, `test=1&seed=${seed}`)
  await expect(page.locator('.won')).toContainText('這個 seed 還在用')
  await expect(page.locator('.points')).not.toContainText('不存檔')
  await page.locator('.spin').click()
  await finish(page)
  await page.getByRole('button', { name: '賠率' }).click()
  await expect(page.locator('dialog')).toContainText(createHash('sha256').update(seed).digest('hex'))
  await expect(page.locator('dialog')).not.toContainText(seed)
  await page.getByRole('button', { name: '換新 seed' }).click()
  await expect(page.locator('dialog')).toContainText(`上一個 seed ${seed}`)
  // The old round still replays from the seed it was played with.
  await page.getByRole('button', { name: '重播 0' }).click()
  await finish(page)
  const { pay } = playRound(maths.kiln, seed, 0)
  if (pay) expect(await shown(page, '.won strong')).toBe(pay)
  else await expect(page.locator('.won strong')).toHaveCount(0)
})

test('an unknown game in the address or the save opens the first one', async ({ page }) => {
  await save(page, { game: 'constructor' })
  await open(page, 'test=1')
  await expect(page.locator('.tab.on')).toHaveText('柴窯')
  await open(page, 'test=1&game=toString')
  await expect(page.locator('.tab.on')).toHaveText('柴窯')
})

test('running out of points offers a free refill', async ({ page }) => {
  await page.goto('/games/slots/?lang=zh')
  await page.evaluate(seed => localStorage.setItem('slots:save', JSON.stringify({ points: 10, bet: 20, game: 'kiln', seed, rounds: {}, past: {} })), seed)
  await page.reload()
  await idle(page)
  await page.getByRole('button', { name: '補 10,000 點' }).click()
  expect(await shown(page, '.points b')).toBe(10000)
})

test('switching games over and over leaves one canvas and no failed work', async ({ page }) => {
  await open(page, `game=kiln&seed=${seed}`)
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press(String(i % 3 + 1))
    await idle(page)
  }
  await expect(page.locator('canvas')).toHaveCount(1)
})
