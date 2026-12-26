import { phone } from '../../../src/ui/phone'
import { test, expect, type Page, type Frame } from '@playwright/test'
import { record } from '../../../src/core/replay'
import { levels } from '../levels'
import { solve } from '../bot'
import { createSim, type Input } from '../sim'
import { encode } from '../save'

const path = '/games/sokoban/'
const output = 'artifacts/sokoban/'
const errors = new WeakMap<Page, string[]>()

test.beforeEach(({ page }) => {
  const log: string[] = []
  errors.set(page, log)
  page.on('console', msg => { if (msg.type() === 'error') log.push(msg.text()) })
  page.on('pageerror', error => log.push(error.message))
})
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]))

async function ready(page: Page, embedded = false): Promise<Frame> {
  const frame = embedded ? await page.locator('iframe').contentFrame().locator('canvas').elementHandle()
    .then(handle => handle.ownerFrame()) : page.mainFrame()
  if (!frame) throw Error('Missing frame')
  await frame.waitForFunction(() => window.__lab?.ready)
  await expect(frame.getByRole('alert')).toHaveCount(0)
  return frame
}

for (const embedded of [false, true]) {
  test(embedded ? 'host save and resume' : 'standalone save and resume', async ({ page }) => {
    const key = embedded ? 'sokoban.host' : 'sokoban.local'
    await page.goto(path + (embedded ? 'host.html' : 'index.html'))
    const game = await ready(page, embedded)
    if (embedded) {
      await page.evaluate(() => {
        const data = { kind: 'request', id: 'foreign', timestamp: Date.now(), method: 'save',
          payload: JSON.stringify({ version: 1, level: 5 }) }
        const source = document.querySelector('iframe')!.contentWindow
        window.dispatchEvent(new MessageEvent('message', { data, origin: 'https://wrong.invalid', source }))
        window.dispatchEvent(new MessageEvent('message', { data, origin: location.origin, source: window }))
      })
      expect(await page.evaluate(k => localStorage.getItem(k), key)).toBeNull()
    }
    const phase = () => game.evaluate(() => window.__lab?.phase)
    expect(await phase()).toBe('title')
    await game.getByRole('button', { name: /Start/ }).click()
    await expect(game.locator('canvas')).toBeInViewport({ ratio: 1 })
    const before = await game.evaluate(() => window.__lab?.hash())
    await game.getByRole('button', { name: 'right' }).click()
    expect(await game.evaluate(() => window.__lab?.hash())).not.toBe(before)
    await page.keyboard.press('z')
    expect(await game.evaluate(() => window.__lab?.hash())).toBe(before)
    await page.keyboard.press('y')
    await page.keyboard.press('r')
    for (const [i, level] of levels.slice(0, 3).entries()) {
      if (i) await page.keyboard.press('Enter')
      for (const dir of solve(level).path) {
        await page.keyboard.press({ up: 'ArrowUp', left: 'a', down: 's', right: 'ArrowRight' }[dir])
      }
      expect(await phase()).toBe('cleared')
      expect(await game.evaluate(() => window.__lab?.state())).toMatchObject({ level: i, pushes: level.par })
      await expect.poll(() => page.evaluate(k => localStorage.getItem(k), key)).toBe(encode(i + 1))
    }
    if (embedded) expect(await page.evaluate(() => localStorage.getItem('sokoban.local'))).toBeNull()
    await page.reload()
    const resumed = await ready(page, embedded)
    expect(await resumed.evaluate(() => window.__lab?.state())).toMatchObject({ level: 3, phase: 'playing', moves: 0 })
  })
}

test('manual replay, repeatable pixels and final victory', async ({ page }) => {
  await page.goto(path + '?test=1')
  await ready(page)
  const canvas = page.locator('canvas')
  const step = (inputs: Input[]) => page.evaluate(batch => window.__lab!.step(batch), inputs)
  const shot = (name: string) => page.screenshot({ path: output + name + '.png' })
  await shot('title')
  const initial = await canvas.screenshot()
  await step(['next', 'right'])
  const moved = await canvas.screenshot()
  expect(moved.equals(initial)).toBe(false)
  await shot('mid')
  await page.reload()
  await ready(page)
  await step(['next', 'right'])
  expect((await canvas.screenshot()).equals(moved)).toBe(true)
  await page.reload()
  await ready(page)
  const inputs: Input[] = []
  for (const level of levels) {
    const batch: Input[] = ['next', ...solve(level).path]
    inputs.push(...batch)
    await step(batch)
  }
  const expected = record(createSim(), inputs)
  expect(await page.evaluate(() => window.__lab!.hash())).toBe(expected.hash)
  expect(await page.evaluate(() => window.__lab!.events)).toEqual(expected.events)
  expect(await page.evaluate(() => window.__lab!.phase)).toBe('finished')
  await shot('finished')
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
  test('touch controls and board fit', async ({ page }) => {
    await page.goto(path + '?test=1')
    await ready(page)
    await page.getByRole('button', { name: /Start/ }).tap()
    await page.getByRole('button', { name: 'right' }).tap()
    expect(await page.evaluate(() => window.__lab?.state())).toMatchObject({ moves: 1 })
    await expect(page.locator('canvas')).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: /restart/i })).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: output + 'phone.png' })
  })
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
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer && this.buffer.length > 1) voices.add(this)
      this.addEventListener('ended', () => voices.delete(this), { once: true })
      return start.apply(this, args)
    }
    const stop = AudioBufferSourceNode.prototype.stop
    AudioBufferSourceNode.prototype.stop = function (when) {
      if (!when) voices.delete(this)
      return stop.call(this, when)
    }
    Object.assign(window, { pending: () => [frames.size, voices.size] })
  })
  await page.goto(path)
  for (let i = 0; i < 10; i++) {
    await ready(page)
    await expect(page.locator('canvas')).toHaveCount(1)
    await page.keyboard.press('Enter')
    // Observe the short voice and tear down in the same browser task.
    await expect.poll(() => page.evaluate(() => {
      for (const key of ['r', 'ArrowRight']) window.dispatchEvent(new KeyboardEvent('keydown', { key, code: key === 'r' ? 'KeyR' : key }))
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
    await phone(page, 'sokoban', /^Start/i)
    for (const name of ['right', 'Undo', 'Redo']) {
      await page.getByRole('button', { name: new RegExp('^' + name, 'i') }).first().tap()
    }
    expect(await page.evaluate(() => window.__lab!.state())).toMatchObject({ phase: 'playing', moves: 1 })
  })
})

for (const embedded of [false, true]) {
  test('preserve completed progress ' + (embedded ? 'host' : 'local'), async ({ page }) => {
    const key = embedded ? 'sokoban.host' : 'sokoban.local'
    await page.goto(path)
    await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key, value: encode(levels.length) })
    await page.goto(path + (embedded ? 'host.html' : 'index.html'))
    const frame = await ready(page, embedded)
    await frame.getByRole('button', { name: /Start/ }).click()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    expect(await frame.evaluate(() => window.__lab!.phase)).toBe('cleared')
    await page.reload()
    await ready(page, embedded)
    expect(await page.evaluate(k => localStorage.getItem(k), key)).toBe(encode(levels.length))
  })
}

for (const moved of [false, true]) {
  test('late host reply, moved=' + moved, async ({ page }) => {
    await page.route('**/host.html', route => route.fulfill({ contentType:'text/html', body:`
      <script>
        onmessage = ({ data, source }) => {
          if (data.method === 'load') window.reply = () => source.postMessage({
            kind:'response', id:data.id, timestamp:Date.now(), ok:true, payload:'${encode(3)}'
          },location.origin)
        }
      </script><iframe src="./index.html" width="800" height="700"></iframe>` }))
    await page.goto(path + 'host.html')
    const frame = await ready(page, true)
    const note = frame.getByRole('status')
    await expect(note).toContainText('Host', { timeout: 1000 })
    await frame.getByRole('button', { name: /Start/ }).click()
    if (moved) await page.keyboard.press('ArrowRight')
    await page.evaluate(() => Reflect.get(window,'reply')())
    await expect(note).toHaveCount(0)
    await expect.poll(() => frame.evaluate(() => window.__lab!.state())).toMatchObject({
      level: moved ? 0 : 3, moves: moved ? 1 : 0, phase: 'playing',
    })
  })
}
