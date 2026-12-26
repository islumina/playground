import { expect, test as base, type Page } from '@playwright/test'
import { address, games } from '../games/index.ts'

// Every test fails on a console error, an exception or a missing file.
const test = base.extend<{ clean: void }>({
  clean: [async ({ page }, use) => {
    const problems: string[] = []
    page.on('console', message => { if (message.type() === 'error') problems.push(message.text()) })
    page.on('pageerror', error => problems.push(error.message))
    page.on('response', response => { if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`) })
    await use()
    expect(problems).toEqual([])
  }, { auto: true }],
})

/** What a player sees change first: the state of the game, or of the slot round. */
const state = (page: Page) => page.evaluate(() => {
  const slots = Reflect.get(window, '__slots') as { session: { phase(): string } } | undefined
  const lab = window.__lab
  return slots ? slots.session.phase() : lab?.ready ? lab.phase + lab.hash() : 'loading'
})

for (const [home, lang] of [['/', 'zh-Hant-TW'], ['/en/', 'en']] as const) {
  for (const width of [320, 390, 1280]) {
    test(`${lang} list at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 })
      await page.goto(home)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await expect(page.locator('.tiles a')).toHaveCount(games.length)
      const mainSite = page.locator('header a').first()
      await expect(mainSite).toBeInViewport({ ratio: 1 })
      await expect(mainSite).toHaveAttribute('href', `https://islumina.org${home}`)
      expect(await page.evaluate(async () => {
        for (const image of document.images) { image.loading = 'eager'; await image.decode() }
        return document.documentElement.scrollWidth <= innerWidth
      })).toBe(true)
    })
  }
  for (const game of games) {
    const { id } = game
    test(`${lang} ${id} starts on a landscape phone and goes back`, async ({ page }) => {
      await page.setViewportSize({ width: 734, height: 343 })
      await page.goto(home)
      await page.locator(`.tiles a[href="${address(game, home === '/' ? 'zh' : 'en')}"]`).click()
      await expect.poll(() => state(page), { timeout: 30_000 }).not.toBe('loading')
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      const before = await state(page)
      await page.locator(id === 'mines' ? 'canvas' : '.primary,.main,article button,.roll,.go,.spin').first().click()
      await expect.poll(() => state(page)).not.toBe(before)
      await page.locator(`a[href="${home}"]`).first().click()
      await expect(page).toHaveURL(home)
    })
  }
}

/** Where the picture and the controls are, in whole pixels, and how many pixels the picture has. */
const layout = (page: Page) => page.evaluate(() => [...document.querySelectorAll('canvas,button,a')].flatMap(element => {
  const { x, y, width, height } = element.getBoundingClientRect()
  const pixels = element instanceof HTMLCanvasElement ? ` of ${element.width}x${element.height}` : ''
  return width ? [`${element.tagName} ${[x, y, width, height].map(Math.round).join(' ')}${pixels}`] : []
}))

for (const game of games) {
  test(`${game.id} fits after the phone turns`, async ({ page }) => {
    const upright = { width: 390, height: 844 }, sideways = { width: 844, height: 390 }
    const open = async (size: typeof upright) => {
      await page.setViewportSize(size)
      await page.goto(address(game, 'zh'))
      await expect.poll(() => state(page), { timeout: 30_000 }).not.toMatch(/^loading/)
    }
    // A turned phone must show what a phone that was held that way from the start shows.
    for (const [from, to] of [[upright, sideways], [sideways, upright]] as const) {
      await open(to)
      await expect.poll(async () => { const before = await layout(page); await page.waitForTimeout(300); return before.join() === (await layout(page)).join() }).toBe(true)
      const expected = await layout(page)
      await open(from)
      await page.setViewportSize(to)
      await expect.poll(() => layout(page)).toEqual(expected)
    }
  })
}

for (const game of games) {
  test(`${game.id} opens when the browser blocks site data`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError') } })
    })
    await page.goto(address(game, 'zh'))
    await expect.poll(() => state(page), { timeout: 30_000 }).not.toMatch(/^loading/)
    await expect(page.locator('canvas')).toHaveCount(1)
  })
}

test('manifests, icons and the sitemap load', async ({ request }) => {
  for (const base of ['/', '/en/']) {
    const response = await request.get(base + 'manifest.webmanifest')
    expect(response.headers()['content-type']).toContain('manifest')
    for (const { src } of (await response.json()).icons) expect((await request.get(src)).ok()).toBe(true)
  }
  const sitemap = await (await request.get('/sitemap.xml')).text()
  for (const { id, folder } of games) expect(sitemap).toContain(`/${folder ?? id}/</loc>`)
  expect((await request.get('/nope/')).status()).toBe(404)
})
