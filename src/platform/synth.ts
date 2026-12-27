import { createRng } from '../core/rng'
import type { Clip } from './types'

const rate = 44100

// Times in seconds, glide is the final frequency in Hz, harmonics start at the fundamental.
export function synthWav(clip: Clip): Uint8Array {
  if (!Array.isArray(clip) || !clip.length || clip.length > 256) throw new RangeError('Invalid clip')
  let length = 0
  for (const { frequency, duration, glide = frequency, start = 0, gain = .3,
    noise = 0, noiseCutoff, attack = .005, release = .03, harmonics = [1] } of clip) {
    if (!Array.isArray(harmonics) || !harmonics.length || harmonics.length > 32 ||
      (noiseCutoff !== undefined && (!Number.isFinite(noiseCutoff) ||
        noiseCutoff <= 0 || noiseCutoff > rate / 2)) ||
      ![frequency, glide, duration, start, gain, noise, attack, release, ...harmonics]
        .every(n => Number.isFinite(n) && n >= 0) ||
      frequency > rate / 2 || glide > rate / 2 || duration < 1 / rate || start + duration > 60 ||
      gain > 1 || noise > 1 || harmonics.some(n => n > 1)) throw new RangeError('Invalid note')
    length = Math.max(length, Math.ceil((start + duration) * rate))
  }
  const samples = new Float32Array(length)
  const rng = createRng(314)
  for (const { frequency, duration, glide = frequency, start = 0, gain = .3,
    noise = 0, noiseCutoff, attack = .005, release = .03, harmonics = [1] } of clip) {
    const offset = Math.floor(start * rate)
    const alpha = noiseCutoff === undefined ? 0 : 1 - Math.exp(-2 * Math.PI * noiseCutoff / rate)
    let low = 0, filtered = 0
    for (let i = 0; i < duration * rate; i++) {
      const t = i / rate
      const phase = 2 * Math.PI * t * (frequency + (glide - frequency) * t / (2 * duration))
      const envelope = Math.min(1, attack ? t / attack : 1, release ? (duration - t) / release : 1)
      let wave = noise * (rng.next() * 2 - 1)
      if (alpha) {
        low += alpha * (wave - low)
        filtered += alpha * (low - filtered)
        wave = filtered
      }
      for (const [h, amplitude] of harmonics.entries()) wave += amplitude * Math.sin((h + 1) * phase)
      samples[offset + i] = samples[offset + i]! + gain * envelope * wave
    }
  }
  const bytes = new Uint8Array(44 + length * 2)
  const view = new DataView(bytes.buffer)
  const text = (at: number, value: string) => bytes.set(new TextEncoder().encode(value), at)
  text(0, 'RIFF')
  text(8, 'WAVEfmt ')
  text(36, 'data')
  view.setUint32(4, 36 + length * 2, true)
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  view.setUint32(40, length * 2, true)
  samples.forEach((n, i) => view.setInt16(44 + 2 * i, Math.round(Math.max(-1, Math.min(1, n)) * 32767), true))
  return bytes
}
