import { expect, test as base } from '@playwright/test'
import { games } from '../games/index.ts'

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

for (const [home, lang] of [['/', 'zh-Hant-TW'], ['/en/', 'en']] as const) {
  for (const width of [320, 390, 1280]) {
    test(`${lang} list at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 })
      await page.goto(home)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await expect(page.locator('.tiles a')).toHaveCount(games.length)
      expect(await page.evaluate(async () => {
        for (const image of document.images) { image.loading = 'eager'; await image.decode() }
        return document.documentElement.scrollWidth <= innerWidth
      })).toBe(true)
    })
  }
  for (const { id } of games) {
    test(`${lang} ${id} starts on a landscape phone and goes back`, async ({ page }) => {
      await page.setViewportSize({ width: 734, height: 343 })
      await page.goto(home)
      await page.locator(`.tiles a[href^="/${id}/"]`).click()
      await page.waitForFunction(() => window.__lab?.ready)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await page.locator('.primary,.main,article button').first().click()
      await expect.poll(() => page.evaluate(() => window.__lab!.phase)).not.toBe('title')
      await page.locator('header a').click()
      await expect(page).toHaveURL(home)
    })
  }
}

test('manifests, icons and the sitemap load', async ({ request }) => {
  for (const base of ['/', '/en/']) {
    const response = await request.get(base + 'manifest.webmanifest')
    expect(response.headers()['content-type']).toContain('manifest')
    for (const { src } of (await response.json()).icons) expect((await request.get(src)).ok()).toBe(true)
  }
  const sitemap = await (await request.get('/sitemap.xml')).text()
  for (const { id } of games) expect(sitemap).toContain(`/${id}/</loc>`)
  expect((await request.get('/nope/')).status()).toBe(404)
})
