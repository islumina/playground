import type { Difficulty, song } from './chart'
import type { Hit, Input } from './sim'

export function play({ charts }: typeof song, difficulty: Difficulty, delay = 0): Hit[] {
  return charts[difficulty].flatMap(({ lane, songMs, hold }) => [
    { lane, songMs: songMs + delay, down: true },
    { lane, songMs: songMs + delay + (hold || 55), down: false },
  ]).sort((a, b) => a.songMs - b.songMs)
}

export function run(track: typeof song, difficulty: Difficulty, delay = 0): Input[] {
  return [difficulty, 'ready', ...play(track, difficulty, delay), { songMs: track.duration }]
}
