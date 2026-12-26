import { expect, type Page } from '@playwright/test'

export async function phone(page: Page, game: string, start: RegExp) {
  const sizes = [[390,844], [360,640], [844,390]] as const
  for (const [width,height] of sizes) {
    await page.setViewportSize({ width,height })
    await page.goto('/games/' + game + '/')
    await page.waitForFunction(() => window.__lab?.ready)
    if (width === 390) {
      const phase = await page.evaluate(() => {
        const lab = window.__lab!
        lab.step([lab.id === 'rhythm' ? 'easy' : 'next'])
        return lab.phase
      })
      expect(phase).toBe('title')
    }
    for (const phase of ['title','play']) {
      if (phase === 'play') {
        await page.getByRole('button', { name:start }).tap()
        await page.waitForFunction(() => ['playing','building'].includes(window.__lab!.phase))
      }
      const errors = await page.evaluate(() => {
        const issues: string[] = []
        const canvas = document.querySelector('canvas')!.getBoundingClientRect()
        for (const el of document.querySelectorAll('button,a,input,canvas')) {
          const r = el.getBoundingClientRect()
          const name = el.getAttribute('aria-label') || el.textContent || el.tagName
          if (r.width < 44 || r.height < 44 || r.top < 0 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight)
            issues.push(name + ' ' + [r.x,r.y,r.width,r.height].map(Math.round))
          if (!el.matches('canvas,.site,article .primary') && r.left < canvas.right && r.right > canvas.left &&
              r.top < canvas.bottom && r.bottom > canvas.top) issues.push(name + ' covers playfield')
        }
        if (innerWidth > innerHeight) {
          for (const button of document.querySelectorAll('nav button,aside button,.pads button')) {
            const r = button.getBoundingClientRect()
            if (r.left < canvas.right && r.right > canvas.left) issues.push('Controls must sit beside the canvas')
          }
        }
        return issues
      })
      expect(errors, game + ' ' + width + ' ' + phase).toEqual([])
      expect(await page.locator('meta[name=viewport]').getAttribute('content')).toContain('viewport-fit=cover')
      await page.screenshot({ path: 'artifacts/after/phone/'+game+'-'+width+'-'+phase+'.png' })
    }
  }
}
