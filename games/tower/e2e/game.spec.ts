import { phone } from '../../../src/ui/phone'
import { test, expect, type Page } from '@playwright/test'
import { record } from '../../../src/core/replay'
import { createSim, type Input } from '../sim'
import { play } from '../bot'

const path = '/games/tower/'
const output = 'artifacts/tower/'
const errors = new WeakMap<Page, string[]>()
test.beforeEach(({ page }) => {
  const log: string[] = []
  errors.set(page, log)
  page.on('console', msg => { if (msg.type() === 'error') log.push(msg.text()) })
  page.on('pageerror', error => log.push(error.message))
})
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]))

async function ready(page: Page) {
  await page.waitForFunction(() => window.__lab?.ready)
  await expect(page.getByRole('alert')).toHaveCount(0)
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const step = (page: Page, inputs: Input[]) => page.evaluate(batch => window.__lab!.step(batch), inputs)
const shot = (page: Page, name: string) => page.screenshot({ path: output + name + '.png' })

test('live clicks, paid kill and paused orders', async ({ page }) => {
  await page.goto(path)
  await ready(page)
  await button(page, 'Start').click()
  await button(page, 'Site 1').click()
  await button(page, 'Arrow 45').click()
  const gold = page.getByTestId('gold')
  await expect(gold).toHaveText('75 gold')
  await button(page, 'Start wave').click()
  await page.waitForFunction(() => window.__lab!.events.includes('kill'))
  await expect.poll(async () => parseInt(await gold.innerText())).toBeGreaterThan(75)
  await page.keyboard.press('Space')
  await button(page, 'Site 2').click()
  await page.keyboard.press('c')
  await expect(page.getByText(/Site 2 · cannon/)).toBeVisible()
  const frozen = await page.evaluate(() => window.__lab!.hash())
  await page.waitForTimeout(150)
  expect(await page.evaluate(() => window.__lab!.hash())).toBe(frozen)
  await button(page, '4×').click()
  await button(page, 'Resume').click()
  await page.waitForFunction(h => window.__lab!.hash() !== h, frozen)
})

test('Node campaign matches browser events, hash and repeatable pixels', async ({ page }) => {
  await page.goto(path + '?test=1')
  await ready(page)
  await shot(page, 'title')
  const canvas = page.locator('canvas')
  const title = await canvas.screenshot()
  const inputs = play('campaign', createSim())
  const expected = record(createSim(), inputs)
  const sim = createSim()
  const marks = new Map<string, number>()
  for (const [i, input] of inputs.entries()) {
    sim.step(input)
    const s = sim.state()
    if (i === 2) marks.set('build', i + 1)
    if (!marks.has('mid-wave') && s.time >= 60 && s.creeps.length >= 2) marks.set('mid-wave', i + 1)
    if (!marks.has('splash') && s.blasts.some(b => s.time - b.at === 4)) marks.set('splash', i + 1)
    if (!marks.has('boss') && s.creeps.some(c => c.kind === 3 && c.distance > 120)) marks.set('boss', i + 1)
  }
  expect(marks.size).toBe(4)
  marks.set('victory', inputs.length)
  let offset = 0
  for (const [name, end] of marks) {
    await step(page, inputs.slice(offset, end))
    await shot(page, name)
    if (name === 'mid-wave') {
      const pixels = await canvas.screenshot()
      expect(pixels.equals(title)).toBe(false)
      await page.reload()
      await ready(page)
      await step(page, inputs.slice(0, end))
      expect((await canvas.screenshot()).equals(pixels)).toBe(true)
    }
    offset = end
  }
  expect(await page.evaluate(() => window.__lab!.phase)).toBe('victory')
  expect(await page.evaluate(() => window.__lab!.hash())).toBe(expected.hash)
  expect(await page.evaluate(() => window.__lab!.events)).toEqual(expected.events)
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
  test('touch and defeat', async ({ page }) => {
    await page.goto(path + '?test=1')
    await ready(page)
    await button(page, 'Start').tap()
    await button(page, 'Site 3').tap()
    await button(page, 'Frost 50').tap()
    await expect(page.locator('canvas')).toBeInViewport({ ratio: 1 })
    await expect(button(page, 'Start wave')).toBeInViewport({ ratio: 1 })
    await shot(page, 'phone')
    await button(page, 'Sell +37').tap()
    await button(page, 'Start wave').tap()
    await step(page, Array<Input>(600).fill('tick'))
    expect(await page.evaluate(() => window.__lab!.phase)).toBe('defeat')
    await shot(page, 'defeat')
    await button(page, 'Retry').tap()
    await expect(page.getByTestId('gold')).toHaveText('120 gold')
  })
})

test('crowd reports live frame intervals', async ({ page }) => {
  await page.goto(path + '?crowd=1')
  await ready(page)
  const draws = await page.locator('canvas').evaluate(async canvas => {
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Expected the game canvas')
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    if (!gl) throw new Error('Expected WebGL')
    const { drawElements, drawArrays } = gl
    let calls = 0
    gl.drawElements = (...args) => { calls++; drawElements.call(gl, ...args) }
    gl.drawArrays = (...args) => { calls++; drawArrays.call(gl, ...args) }
    const nextFrame = () => new Promise<number>(resolve => requestAnimationFrame(resolve))
    const samples: number[] = []
    try {
      await nextFrame() // Discard the partial interval after attaching the counter.
      while (samples.length < 30) {
        calls = 0
        await nextFrame()
        samples.push(calls)
      }
      return samples
    } finally {
      gl.drawElements = drawElements
      gl.drawArrays = drawArrays
    }
  })
  const report = await page.evaluate(() => Reflect.get(window.__lab!, 'frameTimes'))
  console.log({ ...report, draws, maxDraws: Math.max(...draws) })
  expect(report.count).toBeGreaterThanOrEqual(30)
  expect(Math.min(...draws)).toBeGreaterThan(0)
  expect(Math.max(...draws)).toBeLessThanOrEqual(8)
  expect(report.alive).toBe(2500)
  expect(report.medianMs).toBeGreaterThan(0)
  expect(report.p99Ms).toBeGreaterThanOrEqual(report.medianMs)
})
test('ten mount cycles cancel pending frames and voices', async ({ page }) => {
  await page.addInitScript(() => {
    const frames = new Set<number>()
    const request = window.requestAnimationFrame.bind(window)
    const cancel = window.cancelAnimationFrame.bind(window)
    window.requestAnimationFrame = fn => {
      const id = request(time => { frames.delete(id); fn(time) })
      frames.add(id)
      return id
    }
    window.cancelAnimationFrame = id => { frames.delete(id); cancel(id) }
    const voices = new Set<AudioBufferSourceNode>()
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function(...args) {
      if (this.buffer && this.buffer.length > 1) voices.add(this)
      this.addEventListener('ended', () => voices.delete(this), { once: true })
      return start.apply(this, args)
    }
    const stop = AudioBufferSourceNode.prototype.stop
    AudioBufferSourceNode.prototype.stop = function(when) {
      if (!when) voices.delete(this)
      return stop.call(this, when)
    }
    Object.assign(window, { pending: () => [frames.size, voices.size] })
  })
  await page.goto(path)
  for (let i = 0; i < 10; i++) {
    await ready(page)
    await expect(page.locator('canvas')).toHaveCount(1)
    await button(page, 'Start').click()
    // Observe the short voice and tear down in the same browser task.
    await expect.poll(() => page.evaluate(() => {
      for (const key of ['a', 's']) window.dispatchEvent(new KeyboardEvent('keydown', { key }))
      const pending = Reflect.get(window, 'pending')
      if (!pending()[1]) return false
      window.dispatchEvent(new PageTransitionEvent('pagehide'))
      return pending()[1] === 0
    }), { intervals: [20, 50] }).toBe(true)
    await expect(page.locator('canvas')).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => Reflect.get(window, 'pending')())).toEqual([0, 0])
    if (i < 9) await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')))
  }
})

test.describe('phone layout', () => {
  test.use({ hasTouch: true })
  test('targets and landscape play', async ({ page }) => {
    await phone(page, 'tower', /Start/i)
    for (const name of ['Site 2', 'Arrow 45', 'Start wave']) {
      await page.getByRole('button', { name: new RegExp('^' + name, 'i') }).first().tap()
    }
    expect(await page.evaluate(() => window.__lab!.phase)).toBe('wave')
  })
})
