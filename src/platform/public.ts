import { createAudio, type Sound } from 'aiaudiojs'
import { createPool } from 'aipooljs'
import { Howler } from 'howler'
import 'pixi.js/unsafe-eval'
import { Application, Graphics } from 'pixi.js'
import type { Clip, Platform } from './types'
import { synthWav } from './synth'

export { synthWav }

export const createStage: Platform['createStage'] = (canvas, options) => {
  const instance = new Application()
  let disposed = false
  let ready = false
  const destroy = () => instance.destroy(false, { children: true })
  const app = instance.init({
    ...options, canvas, preference: ['webgl'], resolution: Math.min(devicePixelRatio, 2),
    autoStart: false, preserveDrawingBuffer: true,
  }).then(() => {
    ready = true
    if (disposed) destroy()
    return instance
  })
  return { app, dispose() {
    if (!disposed && ready) destroy()
    disposed = true
  } }
}

export const createSound: Platform['createSound'] = <N extends string>(
  { clips, storageKey }: { clips: Record<N, Clip>, storageKey: string },
) => {
  let muted = false
  try { muted = typeof window !== 'undefined' && window.localStorage.getItem(storageKey) === '1' } catch { /* Storage is optional. */ }
  // Howler suspends after 30 idle seconds. On iOS that never settles for a context
  // no tap has started, and every later sound stays queued (howler issue 1524).
  Howler.autoSuspend = false
  const audio = createAudio({ volume: muted ? 0 : 1 })
  const sounds = new Map<N, Sound>()
  const load = async () => {
    const loaded: N[] = []
    const failed: { name: N, error: unknown }[] = []
    await Promise.all((Object.keys(clips) as N[]).map(async name => {
      try {
        const bytes = synthWav(clips[name])
        let binary = ''
        for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
        const sound = await audio.load('data:audio/wav;base64,' + btoa(binary))
        sounds.set(name, sound)
        loaded.push(name)
      } catch (error) { failed.push({ name, error }) }
    }))
    return { loaded, failed }
  }
  let pending: ReturnType<typeof load> | undefined
  return {
    load: () => pending ??= load(),
    play: (name: N, options) => sounds.get(name)?.play(options),
    sound: (name: N) => sounds.get(name),
    audio,
    get muted() { return muted },
    setMuted(value) {
      muted = value
      audio.volume = muted ? 0 : 1
      try { localStorage.setItem(storageKey, muted ? '1' : '0') } catch { /* Session only. */ }
    },
    dispose() { audio.disposeAll(); sounds.clear() },
  }
}

export const createSparks: Platform['createSparks'] = (layer, { size = 128, colour = 0xffce65, rng = Math.random } = {}) => {
  const dots: Graphics[] = []
  const pool = createPool({
    size, onOverflow: 'null',
    create() {
      const dot = new Graphics().circle(0, 0, 2).fill(colour)
      dots.push(dot)
      return { dot, dx: 0, dy: 0 }
    },
    reset: p => p.dot.removeFromParent(),
  })
  const live = new Set<NonNullable<ReturnType<typeof pool.acquire>>>()
  return {
    get active() { return pool.alive },
    burst(x, y, count) {
      for (let i = 0; i < count; i++) {
        const p = pool.acquire()
        if (!p) break
        p.dot.position.set(x, y)
        p.dot.alpha = 1
        p.dx = (rng() - .5) * .3
        p.dy = -rng() * .2
        live.add(p)
        layer.addChild(p.dot)
      }
    },
    update(dtMs) {
      for (const p of live) {
        p.dot.x += p.dx * dtMs
        p.dot.y += p.dy * dtMs
        p.dy += .0005 * dtMs
        p.dot.alpha -= dtMs / 450
        if (p.dot.alpha <= 0) {
          live.delete(p)
          pool.release(p)
        }
      }
    },
    dispose() {
      if (pool.disposed) return
      pool.drain()
      live.clear()
      for (const dot of dots) dot.destroy()
      dots.length = 0
      pool.dispose()
    },
  }
}
