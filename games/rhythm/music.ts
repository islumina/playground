import { createSound, synthWav } from '#platform'
import type { Sound } from 'aiaudiojs'
import { arrange, barMs, duration } from './chart'

export function smoothSeek() {
  let value = 0, previous = 0
  return (seekMs: number, wallMs: number) => {
    // Interpolate Web Audio render quanta, but never free-run on a stalled source.
    const predicted = value + wallMs - previous
    previous = wallMs
    const error = Math.max(-4, Math.min(4, predicted - seekMs))
    value = Math.max(value, seekMs + error * .7)
    return Math.min(duration, value)
  }
}

export async function renderSong(progress: (n: number) => void, signal: AbortSignal) {
  const chunks = duration / barMs * 2
  let wav = new Uint8Array()
  for (let i = 0; i < chunks; i++) {
    await new Promise(resolve => setTimeout(resolve, 0))
    signal.throwIfAborted()
    const part = synthWav(arrange(Math.floor(i / 2), i % 2))
    const length = part.length - 44
    if (!i) {
      wav = new Uint8Array(44 + chunks * length)
      wav.set(part.subarray(0, 44))
      const header = new DataView(wav.buffer)
      header.setUint32(4, wav.length - 8, true)
      header.setUint32(40, wav.length - 44, true)
    }
    wav.set(part.subarray(44), 44 + i * length)
    progress(Math.floor(90 * (i + 1) / chunks))
  }
  let binary = ''
  for (let i = 0; i < wav.length; i += 8192) {
    binary += String.fromCharCode(...wav.subarray(i, i + 8192))
    if ((i + 8192) % 524288 === 0) {
      await new Promise(resolve => setTimeout(resolve, 0))
      signal.throwIfAborted()
    }
  }
  progress(96)
  return 'data:audio/wav;base64,' + btoa(binary)
}

export function music(progress: (n: number) => void) {
  const bank = createSound({ storageKey: 'rhythm.muted', clips: {
    menu: [293.66, 440, 523.25, 659.25, 587.33, 392, 349.23, 440].map((frequency, i) => ({
      frequency, start: i * .25, duration: .25, gain: .16, attack: .025, release: .21, harmonics: [1, .14],
    })),
  } })
  const { audio } = bank
  const lifetime = new AbortController()
  let fade: AbortController | undefined
  let song: Sound | undefined
  let ended = false
  let smooth = smoothSeek()
  const menu = () => bank.sound('menu')!
  const finish = () => { ended = true }
  function preview() {
    void audio.unlock()
    if (!menu().nativeHowl.playing()) menu().play({ loop: true })
  }
  function cancel() {
    fade?.abort()
    fade = undefined
    bank.sound('menu')?.stop()
  }
  function stop() {
    cancel()
    song?.nativeHowl.off('end', finish)
    song?.stop()
  }
  return {
    bank, preview, stop,
    async start() {
      preview()
      if (!song) {
        const url = await renderSong(progress, lifetime.signal)
        song = await audio.load(url, lifetime.signal)
      }
      lifetime.signal.throwIfAborted()
      smooth = smoothSeek()
      ended = false
      song.nativeHowl.once('end', finish)
      fade = new AbortController()
      void audio.crossfade(menu(), song, { duration: 1.2, signal: fade.signal })
      progress(100)
    },
    read() {
      return ended ? duration : smooth(song!.nativeHowl.seek() * 1000, performance.now())
    },
    pause() {
      cancel()
      song!.pause()
      song!.nativeHowl.volume(1)
    },
    resume() {
      void audio.unlock()
      song!.resume()
    },
    dispose() {
      lifetime.abort()
      stop()
      bank.dispose()
    },
  }
}
