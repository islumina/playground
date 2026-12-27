import type { Note } from '../../src/platform/types'

export const bpm = 120
export const beat = 60000 / bpm
export const barMs = beat * 4
export const duration = barMs * 24
const windows = { perfect: 35, good: 90, miss: 140 }
export type Difficulty = 'easy' | 'hard'
export const keys = ['D', 'F', 'J', 'K']

const roots = [38, 34, 41, 36, 38, 43, 34, 33]
const riffs = ['02132031', '31021302', '12302103', '23103210']
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
type Cue = { songMs: number, lane: number, hold: number, extra: boolean, pitch: number }

const melody: Cue[] = []
for (let bar = 1; bar < 23; bar++) {
  const riff = riffs[(bar + Math.floor(bar / 4)) % riffs.length]!
  const root = roots[(bar - 1) % roots.length]!
  for (let i = 0; i < 8; i++) {
    const sustain = i === 4 && (bar % 3 === 0 || bar === 22)
    const lane = Number(riff[i])
    const pitch = root + 24 + [0, root === 38 || root === 43 ? 3 : 4, 7, 12][lane]!
    const songMs = bar * barMs + i * beat / 2
    melody.push({ songMs, lane, pitch, hold: sustain ? beat * 1.5 : 0, extra: i % 2 === 1 })
    if (bar >= 9 && i % 4 === 0) {
      melody.push({ songMs, lane: (lane + 2) % 4, pitch: root + 12, extra: true, hold: 0 })
    }
    if (sustain) break
  }
}
export const charts = { easy: melody.filter(n => !n.extra), hard: melody }

export const song = { charts, duration, keys, windows }

export function arrange(bar: number, half: number): Note[] {
  const notes: Note[] = []
  const root = roots[Math.max(0, bar - 1) % roots.length]!
  for (let i = half * 4; i < half * 4 + 4; i++) {
    const start = (i % 4) * beat / 2000
    if (i % 4 === 0 || i === 5) notes.push({ start, frequency: 146, glide: 30, duration: .16, gain: .35, release: .14 })
    if (i % 4 === 2) notes.push({ start, frequency: 190, noise: 1, noiseCutoff: 1600, harmonics: [.14], duration: .13, gain: .5, release: .12 })
    notes.push({ start, frequency: 0, noise: 1, noiseCutoff: 2000, duration: .06, release: .058, gain: i % 2 ? .22 : .1 })
    if (bar && i % 2 === 0) notes.push({
      start, frequency: hz(root + (i === 6 ? 7 : 0)), duration: .41, gain: .21, harmonics: [1, .35], release: .2,
    })
  }
  for (const n of melody) {
    const ms = n.songMs - (bar + half / 2) * barMs
    if (ms >= 0 && ms < barMs / 2) notes.push({
      start: ms / 1000, frequency: hz(n.pitch), duration: n.hold / 1000 || .19,
      gain: n.extra ? .105 : .19, harmonics: [1, .16, .07], attack: .015, release: .12,
    })
  }
  // Keep even the rests sample-aligned when joining bars.
  notes.push({ frequency: 0, gain: 0, duration: barMs / 2000 })
  return notes
}
