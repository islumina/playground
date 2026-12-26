import { createAudio, type PlayOptions, type Sound } from 'aiaudiojs'
import { synthWav, type Clip } from './synth.ts'

const key = 'slots:muted'

/** One controller for the page: Howler has a single master volume. Clip sets are loaded per game. */
export function createSound() {
  let muted = false
  try { muted = localStorage.getItem(key) === '1' } catch { /* Storage is optional. */ }
  const audio = createAudio({ volume: muted ? 0 : 1 })
  const sounds = new Map<string, Promise<Sound | null>>()
  let voice = ''
  return {
    use(set: string, clips: Record<string, Clip>) {
      voice = set
      for (const [name, clip] of Object.entries(clips)) {
        const id = set + '/' + name
        if (sounds.has(id)) continue
        let binary = ''
        for (const byte of synthWav(clip)) binary += String.fromCharCode(byte)
        sounds.set(id, audio.load('data:audio/wav;base64,' + btoa(binary)).catch((error: unknown) => {
          console.warn('Sound did not load', id, error)
          return null
        }))
      }
    },
    play(name: string, options?: PlayOptions) {
      void sounds.get(voice + '/' + name)?.then(sound => sound?.play(options)).catch(() => { /* The page is closing. */ })
    },
    get muted() { return muted },
    setMuted(value: boolean) {
      muted = value
      audio.volume = muted ? 0 : 1
      try { localStorage.setItem(key, muted ? '1' : '0') } catch { /* This visit only. */ }
    },
    dispose() { audio.disposeAll(); sounds.clear() },
  }
}
