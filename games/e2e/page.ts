import { expect, test, type Page } from '@playwright/test'

/** Fails a test on any console error or warning that is not about the machine it runs on. */
export function guard() {
  const errors = new WeakMap<Page, string[]>()
  test.beforeEach(({ page }) => {
    const log: string[] = []
    errors.set(page, log)
    page.on('console', message => { if (['error', 'warning'].includes(message.type())) log.push(message.text()) })
    page.on('pageerror', error => log.push(error.message))
  })
  test.afterEach(({ page }) => expect(errors.get(page)!.filter(text => !/GPU stall|AudioContext/.test(text))).toEqual([]))
}
export async function open(page: Page, game: string, query = 'seed=42') {
  await page.goto(`/games/${game}/index.html?${query}`)
  await page.waitForFunction(() => window.__lab?.ready && getComputedStyle(document.querySelector('main')!).opacity === '1')
}
export const state = <T>(page: Page) => page.evaluate(() => window.__lab!.state()) as Promise<T>
export const step = (page: Page, inputs: readonly unknown[]) => page.evaluate(batch => window.__lab!.step(batch), inputs)

/** The picture alone, without the page laid over it. */
export const pixels = (page: Page) => page.evaluate(() => document.querySelector('canvas')!.toDataURL())

/** Nothing off screen, no overlaps, every button at least 44 px. */
export const issues = (page: Page, parts: string) => page.evaluate(parts => {
  const out: string[] = []
  const seen = [...document.querySelectorAll(parts)].filter(el => !el.closest('dialog'))
    .map(el => ({ name: el.getAttribute('aria-label') ?? (el.textContent.trim() || el.className.toString()), r: el.getBoundingClientRect(), tap: el.matches('button,input') }))
  for (const { name, r, tap } of seen) {
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(name + ' off screen')
    if (tap && (r.width < 44 || r.height < 44)) out.push(name + ' too small')
  }
  for (const [i, a] of seen.entries()) for (const b of seen.slice(i + 1)) {
    if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 1) out.push(a.name + ' overlaps ' + b.name)
  }
  for (const el of document.querySelectorAll('main button, main p')) if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') out.push((el.textContent.trim() || el.className) + ' is cut')
  if (document.documentElement.scrollWidth > innerWidth) out.push('scrolls sideways')
  return out
}, parts)
export const sizes = [[390, 844], [360, 640], [844, 390], [667, 375], [820, 1180], [1280, 800]] as const

/** Leaves and returns ten times. Each visit must end with no canvas and no pending frame. */
export async function visits(page: Page, game: string, act: () => Promise<unknown>) {
  await page.addInitScript(() => {
    const frames = new Set<number>(), request = requestAnimationFrame.bind(window), cancel = cancelAnimationFrame.bind(window)
    window.requestAnimationFrame = fn => { const id = request(time => { frames.delete(id); fn(time) }); frames.add(id); return id }
    window.cancelAnimationFrame = id => { frames.delete(id); cancel(id) }
    Object.assign(window, { pending: () => frames.size })
  })
  await open(page, game)
  for (let i = 0; i < 10; i++) {
    await page.waitForFunction(() => window.__lab?.ready)
    await expect(page.locator('canvas')).toHaveCount(1)
    await act()
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
    await expect(page.locator('canvas')).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => Reflect.get(window, 'pending')())).toBe(0)
    if (i < 9) await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')))
  }
}
