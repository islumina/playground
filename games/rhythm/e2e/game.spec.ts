import { phone } from '../../../src/ui/phone'
import { expect, test, type Page } from '@playwright/test'
import { record } from '../../../src/core/replay'
import { play, run } from '../bot'
import { song, duration, keys } from '../chart'
import { createSim, type Input, type State } from '../sim'

const path = '/games/rhythm/'
const errors = new WeakMap<Page, string[]>()
declare global {
  interface Window {
    suspendSong(): Promise<void>
    probe(): { started: number, live: number, frames: number, frameMs: number, sourceMs: number, songAt: number }
  }
}
test.beforeEach(async ({ page }) => {
  const log: string[] = []
  errors.set(page, log)
  page.on('console', msg => { if (msg.type() === 'error') log.push(msg.text()) })
  page.on('pageerror', error => log.push(error.message))
  await page.addInitScript(() => {
    const frames = new Set<number>()
    const request = requestAnimationFrame.bind(window), cancel = cancelAnimationFrame.bind(window)
    let frameTime = -1, frameMs = -1
    window.requestAnimationFrame = fn => {
      const id = request(t => {
        frames.delete(id)
        if (frameTime !== t) {
          frameTime = t
          frameMs = window.probe().sourceMs
        }
        fn(t)
      })
      frames.add(id)
      return id
    }
    window.cancelAnimationFrame = id => { frames.delete(id); cancel(id) }
    const voices = new Set<AudioBufferSourceNode>()
    const start = AudioBufferSourceNode.prototype.start
    let started = 0, origin = 0, songAt = 0
    let song: AudioBufferSourceNode | undefined
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args)
      if (!this.buffer || this.buffer.length <= 1) return
      started++
      voices.add(this)
      if (this.buffer.duration > 40) {
        song = this
        songAt = performance.now()
        origin = Math.max(this.context.currentTime, args[0] ?? 0) - (args[1] ?? 0)
      }
      this.addEventListener('ended', () => voices.delete(this), { once: true })
    }
    window.suspendSong = () => (song!.context as AudioContext).suspend()
    window.probe = () => ({
      started, live: voices.size, frames: frames.size, songAt, frameMs,
      sourceMs: song && voices.has(song) ? (song.context.currentTime - origin) * 1000 : -1,
    })
  })
})
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]))

const ready = (page: Page) => page.waitForFunction(() => window.__lab?.ready)
const phase = (page: Page, target: string) => page.waitForFunction(p => window.__lab?.phase === p, target)
const click = (page: Page, name: RegExp) => page.getByRole('button', { name }).click()
const probe = (page: Page) => page.evaluate(() => window.probe())
const step = (page: Page, inputs: Input[]) => page.evaluate(batch => window.__lab!.step(batch), inputs)

test('stepped replay, pixel comparison and gallery', async ({ page }) => {
  const shot = (name: string) => page.screenshot({ path: 'artifacts/rhythm/' + name + '.png' })
  const canvas = page.locator('canvas')
  await page.goto(path + '?test=1')
  await ready(page)
  await shot('title')
  const title = await canvas.screenshot()
  for (const level of ['easy', 'hard'] as const) {
    const ms = 26500
    const mid: Input[] = [level, 'ready', ...play(song, level).filter(h => h.songMs <= ms), { songMs: ms }]
    await step(page, mid)
    await shot(level)
    const pixels = await canvas.screenshot()
    expect(pixels.equals(title)).toBe(false)
    await step(page, ['pause'])
    if (level === 'easy') await shot('paused')
    await page.reload()
    await ready(page)
    await step(page, mid)
    expect((await canvas.screenshot()).equals(pixels)).toBe(true)
    await page.reload()
    await ready(page)
    const tape = record(createSim(song), run(song, level))
    await step(page, tape.inputs)
    expect(await page.evaluate(() => window.__lab!.hash())).toBe(tape.hash)
    expect(await page.evaluate(() => window.__lab!.events)).toEqual(tape.events)
    await phase(page, 'results')
  }
  await shot('results')
  await step(page, ['easy', 'ready', { songMs: duration }])
  await phase(page, 'failed')
  await shot('failed')
  expect((await probe(page)).started).toBe(0)
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
  test('saved calibration and touch', async ({ page }) => {
    await page.goto(path + '?test=1')
    await ready(page)
    const slider = page.getByRole('slider', { name: /Offset/ })
    await slider.press('End')
    await page.reload()
    await ready(page)
    await expect(slider).toHaveValue('200')
    await page.getByRole('button', { name: /Play easy/i }).tap()
    await phase(page, 'playing')
    const first = play(song, 'easy')[0]!
    await step(page, [{ songMs: first.songMs + 200 }])
    await page.getByRole('button', { name: keys[first.lane]!, exact: true }).tap()
    expect(await page.evaluate(() => window.__lab!.state())).toMatchObject({ perfect: 1, offset: 200 })
    await expect(page.locator('canvas')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.pads')).toBeInViewport({ ratio: 1 })
    await page.screenshot({ path: 'artifacts/rhythm/phone.png' })
  })
})

test('real playback, five pauses and keyboard performance', async ({ page }) => {
  test.setTimeout(200000)
  await page.goto(path)
  await ready(page)
  await click(page, /^easy$/i)
  await expect.poll(async () => (await probe(page)).live).toBe(1)
  await page.evaluate(() => {
    const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) performance.measure('mix-task', { start: entry.startTime, duration: entry.duration })
    })
    observer.observe({ type: 'longtask' })
  })
  await click(page, /Play easy/i)
  await phase(page, 'playing')
  await expect.poll(async () => (await probe(page)).live).toBe(2)
  await page.waitForFunction(() => window.probe().sourceMs > 1250)
  await expect.poll(async () => (await probe(page)).live).toBe(1)
  // The first frame with notes also compiles a shader, which takes about 300 ms in software rendering, so the
  // intro is reported separately from the synthesis and decoding that this limit is about.
  const longest = await page.evaluate(() => {
    const tasks = performance.getEntriesByName('mix-task')
    const worst = (list: PerformanceEntry[]) => Math.max(0, ...list.map(e => e.duration))
    const { songAt } = window.probe()
    return { loading: worst(tasks.filter(e => e.startTime < songAt)), intro: worst(tasks.filter(e => e.startTime >= songAt)) }
  })
  console.log('longest task (ms, 0 below reporting threshold)', longest)
  // Under 65 ms on a desktop, 206 ms on two slow cloud cores.
  expect(longest.loading).toBeLessThanOrEqual(300)
  const score = () => page.evaluate(() => (window.__lab!.state() as State).score)
  // On a slow machine one key can arrive outside its 90 ms window, so any of the first notes may be the hit.
  for (const hit of play(song, 'easy').filter(h => h.down && h.songMs < 8000)) {
    await page.waitForFunction(ms => window.probe().sourceMs >= ms, hit.songMs)
    await page.keyboard.press(keys[hit.lane]!.toLowerCase())
    if (await score()) break
  }
  expect(await score()).toBeGreaterThan(0)
  await page.waitForFunction(() => window.probe().sourceMs > 4000)
  await click(page, /Restart/)
  await phase(page, 'playing')
  expect(await score()).toBe(0)
  await page.waitForFunction(() => window.probe().sourceMs >= 0)
  const errorsMs = []
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Escape')
    await phase(page, 'paused')
    const hash = await page.evaluate(() => window.__lab!.hash())
    const pausedAt = await page.evaluate(() => (window.__lab!.state() as State).songMs)
    await expect.poll(async () => (await probe(page)).live).toBe(0)
    await page.waitForTimeout(100)
    expect(await page.evaluate(() => window.__lab!.hash())).toBe(hash)
    await page.keyboard.press('Escape')
    await phase(page, 'playing')
    await expect.poll(async () => (await probe(page)).live).toBe(1)
    errorsMs.push(await page.evaluate(async paused => {
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      const simMs = (window.__lab!.state() as State).songMs
      if (simMs < paused) throw Error('Resume moved backwards')
      // The audio device can advance during rendering. Bound the seek by the
      // actual source readings on either side of this frame's update.
      const { frameMs, sourceMs } = window.probe()
      if (frameMs < 0 || sourceMs < frameMs) throw Error('Missing live audio interval')
      return { error: Math.max(0, frameMs - simMs, simMs - sourceMs), end: Math.abs(simMs - sourceMs) }
    }, pausedAt))
  }
  console.log('pause alignment errors (ms)', errorsMs)
  expect(Math.max(...errorsMs.map(e => e.error))).toBeLessThan(3)
  expect(Math.max(...errorsMs.map(e => e.end))).toBeLessThan(6)
  expect((await probe(page)).started).toBeGreaterThanOrEqual(9)
  const metrics = await page.evaluate(async ({ inputs, keys }) => {
    const start = performance.now()
    const source = window.probe().sourceMs
    let last = (window.__lab!.state() as State).songMs
    const initial = last
    let maxJump = 0, backwards = 0, drift = 0, elapsed = 0, i = 0
    let peakDrift = 0, ahead = 0, behind = 0, endedEarly = 0, older = 0, recent = 0, deviceError = 0, longestFrame = 0, seen = start
    const mute = document.querySelector<HTMLButtonElement>('[aria-label="Mute"]')!
    const volume = document.querySelector<HTMLInputElement>('input[type=range]')!
    let muted = false
    while (window.__lab!.phase === 'playing') {
      await new Promise(requestAnimationFrame)
      const now = performance.now()
      const ms = (window.__lab!.state() as State).songMs
      const raw = window.probe().sourceMs
      if (raw >= 0) {
        deviceError = Math.max(deviceError, Math.abs(raw - source - (now - start)))
        // The game may never be ahead of the source, nor behind what the source showed two frames ago.
        // Howler ends a voice by wall clock, so on a lagging device the song finishes before its source does.
        if (window.__lab!.phase === 'playing') ahead = Math.max(ahead, ms - raw)
        else endedEarly = ms - raw
        behind = Math.max(behind, older - ms)
        older = recent
        recent = raw
      }
      longestFrame = Math.max(longestFrame, now - seen)
      seen = now
      maxJump = Math.max(maxJump, ms - last)
      if (ms < last) backwards++
      last = ms
      elapsed = now - start
      drift = ms - initial - elapsed
      peakDrift = Math.max(peakDrift, Math.abs(drift))
      if (ms > 6000 && ms < 9000 && !muted) {
        volume.value = '0.35'
        volume.dispatchEvent(new Event('input', { bubbles: true }))
        mute.click()
        muted = true
      }
      if (ms > 9000 && muted) { mute.click(); muted = false }
      while (i < inputs.length && inputs[i]!.songMs <= ms) {
        const hit = inputs[i++]!
        // Playwright's round trip per key is too slow for a whole song on two cores. Real keys are used above.
        window.dispatchEvent(new KeyboardEvent(hit.down ? 'keydown' : 'keyup', { code: 'Key' + keys[hit.lane], key: keys[hit.lane]!.toLowerCase(), bubbles: true }))
      }
    }
    return { elapsed, drift, peakDrift, maxJump, longestFrame, ahead, behind, endedEarly, deviceError, backwards, state: window.__lab!.state() as State }
  }, { inputs: play(song, 'easy'), keys })
  const { state, ...timing } = metrics
  console.log('playback vs performance.now (ms)', timing)
  expect(state.score).toBeGreaterThan(0)
  expect(state.phase).toBe('results')
  expect(timing.elapsed).toBeGreaterThan(20000)
  expect(timing.backwards).toBe(0)
  // drift and deviceError are only reported: without an audio device currentTime wanders by hundreds of milliseconds.
  expect(timing.ahead).toBeLessThan(5)
  expect(timing.behind).toBeLessThan(5)
  await expect.poll(async () => (await probe(page)).live).toBe(0)
})

test('abort crossfade and unmount ten active scenes', async ({ page }) => {
  test.setTimeout(90000)
  await page.goto(path)
  for (let i = 0; i < 10; i++) {
    await ready(page)
    const before = await probe(page)
    await click(page, /Play easy/i)
    await phase(page, 'playing')
    await expect.poll(async () => (await probe(page)).live).toBe(2)
    expect((await probe(page)).started).toBeGreaterThanOrEqual(before.started + 2)
    if (!i) {
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true })
        document.dispatchEvent(new Event('visibilitychange'))
        Reflect.deleteProperty(document, 'hidden')
      })
      await phase(page, 'paused')
      await expect.poll(async () => (await probe(page)).live).toBe(0)
      await click(page, /Restart/)
      await phase(page, 'playing')
      await expect.poll(async () => (await probe(page)).live).toBe(2)
      await click(page, /^Menu$/)
      await expect.poll(async () => (await probe(page)).live).toBe(0)
      await page.waitForTimeout(1300)
      expect((await probe(page)).live).toBe(0)
      await click(page, /Play easy/i)
      await phase(page, 'playing')
      await expect.poll(async () => (await probe(page)).live).toBe(2)
    }
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
    await expect(page.locator('canvas')).toHaveCount(0)
    await expect.poll(() => probe(page)).toMatchObject({ frames: 0, live: 0 })
    if (i < 9) await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow')))
  }
})

test.describe('phone layout', () => {
  test.use({ hasTouch: true })
  test('targets and landscape play', async ({ page }) => {
    await phone(page, 'rhythm', /Play easy/i)
    const pads = page.locator('.pads button')
    await expect(pads).toHaveText(['D●', 'F▲', 'J■', 'K◆'])
    const ordered = await pads.evaluateAll(buttons => {
      const canvas = document.querySelector('canvas')!.getBoundingClientRect()
      const row = buttons.map(button => button.getBoundingClientRect())
      if (row.some(pad => pad.height < canvas.height)) return false
      row.splice(2, 0, canvas)
      row.unshift(document.querySelector('section')!.getBoundingClientRect())
      return row.every((box, i) => !i || row[i-1]!.right <= box.left)
    })
    expect(ordered).toBe(true)
    for (const name of ['D', 'F', 'Pause', 'Resume']) {
      await page.getByRole('button', { name: new RegExp('^' + name, 'i') }).first().tap()
    }
    expect(await page.evaluate(() => window.__lab!.phase)).toBe('playing')
  })

  test('two thumbs on a chord then a canvas tap', async ({ page }) => {
    await page.setViewportSize({ width:844, height:390 })
    await page.goto(path + '?test=1')
    await ready(page)
    const hits = play(song, 'hard')
    const chord = hits.findIndex((hit, i) => hit.down && hit.songMs === hits[i+1]?.songMs)
    const before = hits.slice(0, chord)
    await step(page, ['hard', 'ready', ...before, { songMs:hits[chord]!.songMs }])
    const perfect = await page.evaluate(() => (window.__lab!.state() as State).perfect)
    const touchPoints = await Promise.all(hits.slice(chord, chord+2).map(async ({ lane }) => {
      const box = (await page.locator('.pads button').nth(lane).boundingBox())!
      return { id:lane, x:box.x + box.width/2, y:box.y + box.height/2 }
    }))
    const session = await page.context().newCDPSession(page)
    await session.send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints })
    await expect(page.locator('.pads .lit')).toHaveCount(2)
    await session.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] })
    await expect(page.locator('.pads .lit')).toHaveCount(0)
    const next = hits.slice(chord+2).find(hit => hit.down)!
    await step(page, [{ songMs:next.songMs }])
    const canvas = (await page.locator('canvas').boundingBox())!
    await page.touchscreen.tap(canvas.x + canvas.width * (next.lane + .5)/4, canvas.y + canvas.height * .9)
    expect(await page.evaluate(() => window.__lab!.state())).toMatchObject({ perfect:perfect+3, miss:0 })
  })
})

test('suspended audio waits for the player', async ({ page }) => {
  await page.goto(path)
  await ready(page)
  await click(page, /Play easy/i)
  await page.waitForFunction(() => window.probe().sourceMs > 1300)
  await page.evaluate(() => window.suspendSong())
  await expect(page.getByText('Paused', { exact:true })).toBeVisible()
  const paused = await page.evaluate(() => window.__lab!.hash())
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => window.__lab!.hash())).toBe(paused)
  await click(page, /Resume/)
  await page.waitForFunction(() => window.probe().sourceMs > 1600, null, { timeout:5000 })
  expect(await page.evaluate(() => window.__lab!.phase)).toBe('playing')
})
