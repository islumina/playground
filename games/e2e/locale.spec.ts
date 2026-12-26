import { expect, test } from '@playwright/test'

test('the browser language is the default', async ({ browser }) => {
  for (const [locale, lang] of [['zh-TW','zh-Hant-TW'],['fr-FR','en']] as const) {
    const page = await browser.newPage({ locale })
    await page.goto('/games/sokoban/')
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    await page.close()
  }
})

test.use({ hasTouch:true, isMobile:true, viewport:{ width:734,height:343 } })

for (const game of ['racer','heist','tower','factory','platformer','rhythm','sokoban']) {
  test(game+' follows ?lang and fits a landscape phone', async ({ page }) => {
    for (const lang of ['zh','en']) {
      await page.goto(`/games/${game}/?test=1&lang=${lang}`)
      await page.waitForFunction(() => window.__lab?.ready)
      await expect(page.locator('html')).toHaveAttribute('lang', lang === 'zh' ? 'zh-Hant-TW' : 'en')
      const start = page.locator('.primary,.main,article button').first()
      if (lang === 'zh') await expect(start).toHaveText(/開始/)
      for (const phase of ['title','play']) {
        if (phase === 'play') await start.tap()
        await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('button,a,input')].filter(el => {
          const r = el.getBoundingClientRect()
          return r.width && (r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight)
        }).map(el => el.textContent)), phase).toEqual([])
      }
    }
  })
}
