import { expect, test, vi } from 'vitest'
import { Howler } from 'howler'
import { Application, Container } from 'pixi.js'
import { createRng } from '../core/rng'
import { createStage, createSound, createSparks, synthWav } from '#platform'

const note = { frequency: 220, duration: .04, start: .01, noise: .3, harmonics: [1, .2], glide: 440 }

test('seeded PCM with a silent lead-in and real samples', () => {
  const wav = synthWav([note])
  expect(wav).toEqual(synthWav([note]))
  const view = new DataView(wav.buffer)
  expect(new TextDecoder().decode(wav.slice(0, 4))).toBe('RIFF')
  expect(new TextDecoder().decode(wav.slice(8, 16))).toBe('WAVEfmt ')
  expect(new TextDecoder().decode(wav.slice(36, 40))).toBe('data')
  expect(view.getUint32(24, true)).toBe(44100)
  expect(view.getUint32(40, true)).toBe(wav.length - 44)
  expect(wav.slice(44, 44 + 882).every(n => !n)).toBe(true)
  expect(wav.slice(926).some(Boolean)).toBe(true)
  expect(wav).not.toEqual(synthWav([{ ...note, noise: 0 }]))
})

test('unfiltered noise preserves legacy PCM and RNG draws for silent notes', () => {
  const duration = .01
  const wav = synthWav([
    { frequency: 0, duration, gain: 0 },
    { frequency: 220, duration, gain: .3, noise: .5, attack: 0, release: 0 },
  ])
  const view = new DataView(wav.buffer)
  const rng = createRng(314)
  for (let i = 0; i < 441; i++) rng.next()
  for (let i = 0; i < 441; i++) {
    const wave = .5 * (rng.next() * 2 - 1) + Math.sin(2 * Math.PI * (i / 44100) * 220)
    expect(view.getInt16(44 + 2 * i, true)).toBe(Math.round(Math.fround(.3 * wave) * 32767) || 0)
  }
})

test('rejects invalid notes and reports clip failures by name', async () => {
  expect(() => synthWav([])).toThrow()
  for (const bad of [{ duration: 0 }, { frequency: NaN }, { gain: -1 }, { start: Infinity },
    { release: -1 }, { duration: 61 }, { harmonics: [NaN] }]) {
    expect(() => synthWav([{ ...note, ...bad }])).toThrow()
  }
  const sound = createSound({ clips: { broken: [] }, storageKey: 'test' })
  expect(await sound.load()).toMatchObject({ loaded: [], failed: [{ name: 'broken' }] })
  expect(sound.sound('broken')).toBeUndefined()
  sound.dispose()
})

test('sound never lets Howler put an unused context to sleep', () => {
  Howler.autoSuspend = true
  const sound = createSound({ clips: { note: [note] }, storageKey: 'test' })
  expect(Howler.autoSuspend).toBe(false)
  sound.dispose()
})

test('sparks recycle and detach from their layer', () => {
  const layer = new Container()
  const sparks = createSparks(layer, { size: 2, rng: () => .5 })
  sparks.burst(0, 0, 3)
  expect(sparks.active).toBe(2)
  sparks.update(500)
  expect(sparks.active).toBe(0)
  sparks.burst(1, 2, 1)
  expect(layer.children).toHaveLength(1)
  sparks.dispose()
  expect(layer.children).toHaveLength(0)
  layer.destroy()
})

test('disposal while Pixi is initialising destroys the application exactly once', async () => {
  const init = vi.spyOn(Application.prototype, 'init').mockResolvedValue()
  const destroy = vi.spyOn(Application.prototype, 'destroy').mockImplementation(() => {})
  vi.stubGlobal('devicePixelRatio', 3)
  vi.stubGlobal('HTMLCanvasElement', class {})
  try {
    const stage = createStage(new HTMLCanvasElement(), { width: 1, height: 1, background: 0 })
    expect(init).toHaveBeenCalledWith(expect.objectContaining({ resolution: 2, autoStart: false }))
    stage.dispose()
    expect(destroy).not.toHaveBeenCalled()
    await stage.app
    stage.dispose()
    expect(destroy).toHaveBeenCalledTimes(1)
  } finally {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  }
})
