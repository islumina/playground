import { expect, test, type Page } from '@playwright/test'
import { pixels } from '../../../games/e2e/page'
import { record } from '../../../src/core/replay'
import { pays, unit, wins } from '../rules'
import { createSim, type Input, type State } from '../sim'

const errors = new WeakMap<Page, string[]>()
test.beforeEach(({ page }) => {
  const log: string[] = []
  errors.set(page, log)
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) log.push(message.text()) })
  page.on('pageerror', error => log.push(error.message))
})
test.afterEach(({ page }) => expect(errors.get(page)!.filter(text => !/GPU stall|AudioContext/.test(text))).toEqual([]))

async function open(page: Page, query = '?seed=42') {
  await page.goto('/games/dice/index.html' + query)
  await page.waitForFunction(() => window.__lab?.ready)
}
const state = (page: Page) => page.evaluate(() => window.__lab!.state() as State)
const settled = (page: Page, round: number) => page.waitForFunction(n => {
  const s = window.__lab!.state() as { round: number, phase: string }
  return s.round === n && s.phase !== 'rolling'
}, round)

test('keyboard: aim, stake, swap and roll until the dice stop by themselves', async ({ page }) => {
  await open(page)
  for (const key of ['ArrowLeft', 'Shift+ArrowLeft', 'ArrowDown', 'f']) await page.keyboard.press(key)
  await page.keyboard.press(' ')
  expect(await state(page)).toMatchObject({ phase: 'rolling', balance: 990 * unit, last: { side: 'under', line: 61, stake: 10 } })
  await page.keyboard.press('ArrowRight')
  await settled(page, 1)
  const { balance, last } = await state(page)
  const payout = wins('under', 61, last!.result) ? 10 * pays(61) : 0
  expect(balance).toBe(990 * unit + payout)
  await expect(page.locator('output')).toContainText(String(last!.result).padStart(2, '0'))
  await expect(page.locator('dd').first()).toHaveText('00–60')
})

test('pointer: drag the line, change the stake, a second press lands the dice at once', async ({ page }) => {
  await open(page)
  const box = (await page.locator('.rail').boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * .8, y, { steps: 5 })
  await page.mouse.up()
  await expect(page.locator('dd').nth(1)).toHaveText('20%')
  await expect(page.locator('dd').nth(2)).toHaveText('×4.95')
  await page.mouse.click(box.x + box.width - 1, y)
  await expect(page.locator('dd').first()).toHaveText('99–99')
  await page.getByRole('button', { name: 'Raise stake' }).click()
  const roll = page.getByRole('button', { name: 'Roll', exact: true })
  await roll.click()
  expect((await state(page)).phase).toBe('rolling')
  await roll.click()
  expect(await state(page)).toMatchObject({ phase: 'ready', round: 1, last: { stake: 50, line: 99 } })
})

test('losing everything offers a fresh start', async ({ page }) => {
  await open(page, '?seed=7&test=1')
  await page.evaluate(() => {
    const lab = window.__lab!
    for (let i = 0; i < 2000 && lab.phase !== 'broke'; i++) {
      const stake = [500, 250, 100, 50, 25, 10, 5, 1].find(n => n * 100 <= (lab.state() as { balance: number }).balance)
      lab.step([{ type: 'roll', side: 'over', line: 99, stake }, { type: 'land' }])
    }
  })
  await page.getByRole('button', { name: 'Start again' }).click()
  expect(await state(page)).toMatchObject({ phase: 'ready', balance: 1000 * unit })
})

test('a seed replays to the same hash as in Node, and to the same pixels', async ({ page }) => {
  const inputs = Array.from({ length: 60 }, (_, i): Input[] => [{ type: 'roll', side: i % 2 ? 'under' : 'over', line: 10 + i, stake: 10 }, { type: 'land' }]).flat()
  const tape = record(createSim(42), inputs)
  const shots: string[] = []
  for (const seed of [42, 42, 43]) {
    await open(page, `?seed=${seed}&test=1`)
    await page.evaluate(batch => window.__lab!.step(batch), inputs.slice(0, 41))
    shots.push(await pixels(page))
    await page.evaluate(batch => window.__lab!.step(batch), inputs.slice(41))
    const same = await page.evaluate(() => window.__lab!.hash()) === tape.hash
    expect(same, 'seed ' + seed).toBe(seed === 42)
  }
  expect(shots[0] === shots[1]).toBe(true)
  expect(shots[0] === shots[2]).toBe(false)
})

for (const [width, height] of [[390, 844], [360, 640], [844, 390], [667, 375], [820, 1180], [1280, 800]] as const) {
  test(`fits ${width}x${height} and plays by touch`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true })
    const page = await context.newPage()
    await open(page)
    await page.getByRole('button', { name: 'Roll', exact: true }).tap()
    await settled(page, 1)
    const issues = await page.evaluate(() => {
      const out: string[] = []
      const seen = [...document.querySelectorAll('button,input,.balance,output,dl')].map(el => ({ name: el.getAttribute('aria-label') ?? el.className ?? el.tagName, r: el.getBoundingClientRect(), tap: el.matches('button,input') }))
      for (const { name, r, tap } of seen) {
        if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(name + ' off screen')
        if (tap && (r.width < 44 || r.height < 44)) out.push(name + ' too small')
      }
      for (const [i, a] of seen.entries()) for (const b of seen.slice(i + 1)) {
        if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 1) out.push(a.name + ' overlaps ' + b.name)
      }
      if (document.documentElement.scrollWidth > innerWidth) out.push('scrolls sideways')
      return out
    })
    expect(issues).toEqual([])
    await page.screenshot({ path: `artifacts/dice-${width}x${height}.png` })
    await context.close()
  })
}

test('leaving and returning ten times keeps one canvas and no running frames', async ({ page }) => {
  await page.addInitScript(() => {
    const frames = new Set<number>(), request = requestAnimationFrame.bind(window), cancel = cancelAnimationFrame.bind(window)
    window.requestAnimationFrame = fn => { const id = request(time => { frames.delete(id); fn(time) }); frames.add(id); return id }
    window.cancelAnimationFrame = id => { frames.delete(id); cancel(id) }
    Object.assign(window, { pending: () => frames.size })
  })
  await open(page)
  for (let i = 0; i < 10; i++) {
    await page.waitForFunction(() => window.__lab?.ready)
    await expect(page.locator('canvas')).toHaveCount(1)
    await page.keyboard.press(' ')
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
    await expect(page.locator('canvas')).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => Reflect.get(window, 'pending')())).toBe(0)
    if (i < 9) await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')))
  }
})
