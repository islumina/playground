import { expect, test } from 'vitest'
import { record, replay } from '../../../src/core/replay'
import { play, run } from '../bot'
import { song, charts, duration } from '../chart'
import { createSim, type Input } from '../sim'
import { renderSong, smoothSeek } from '../music'

for (const level of ['easy', 'hard'] as const) {
  const count = charts[level].reduce((sum, n) => sum + (n.hold ? 2 : 1), 0)
  test(level + ' timing, replay and negative control', () => {
    const tape = record(createSim(song), run(song, level))
    expect(tape.events).toEqual(Array(count).fill('perfect'))
    expect(replay(createSim(song), tape)).toEqual(tape)
    const changed = run(song, level)
    changed.splice(2, 1)
    expect(record(createSim(song), changed).hash).not.toBe(tape.hash)
    const sim = createSim(song)
    record(sim, run(song, level))
    expect(sim.state()).toMatchObject({ phase: 'results', combo: count, accuracy: 100, rank: 'S', score: count * 1000 })
    expect(record(sim, run(song, level, 60)).events).toEqual(Array(count).fill('good'))
    expect(sim.state()).toMatchObject({ accuracy: 60, combo: count, miss: 0 })
    expect(record(createSim(song, 60), run(song, level, 60)).events).toEqual(tape.events)
    record(sim, [level, 'ready', { songMs: duration }])
    expect(sim.state()).toMatchObject({ phase: 'failed', health: 0, miss: 10 })
  })

  test(level + ' frame partition invariance with missed edges and chords', () => {
    for (const stride of [1, 13, 0]) {
      const inputs = play(song, level, 60).filter((_, i) => stride && (stride === 1 || i % stride))
      const frames = (steps: number[]) => {
        const batch: Input[] = [level, 'ready']
        let i = 0, frame = 0, now = 0
        while (now < duration) {
          now = Math.min(duration, now + steps[frame++ % steps.length]!)
          while (i < inputs.length && inputs[i]!.songMs <= now) batch.push(inputs[i++]!)
          batch.push({ songMs: now })
        }
        const { hash, events } = record(createSim(song), batch)
        return { hash, events }
      }
      const expected = frames([duration])
      for (const steps of [[1000 / 60], [1000 / 144], [3, 700, 5, 12, 2333]]) expect(frames(steps)).toEqual(expected)
    }
  })
}

test('hold release, boundaries and pause', () => {
  const hold = charts.easy.find(n => n.hold)!
  for (const [late, grade] of [[0, 'perfect'], [song.windows.perfect, 'perfect'], [song.windows.good, 'good'],
    [song.windows.good + 1, 'miss'], [-400, 'miss'], [song.windows.miss + 1, 'miss']] as const) {
    const sim = createSim(song)
    record(sim, ['easy', 'ready', ...play(song, 'easy').filter(h => h.songMs <= hold.songMs)])
    const before = sim.state()
    sim.step('pause')
    sim.step({ songMs: duration })
    sim.step('resume')
    expect(sim.state()).toEqual(before)
    sim.step({ lane: hold.lane, down: false, songMs: hold.songMs + hold.hold + late })
    expect(sim.events()).toEqual([grade])
  }
})

test('bounded smoothing, clock stalls and regressions', () => {
  const read = smoothSeek()
  const values = [0, 3, 3, 6, 9, 8, 9, 9].map((seek, i) => read(seek, i * 2))
  expect(values[2]).toBeGreaterThan(values[1]!)
  expect(values).toEqual([...values].sort((a, b) => a - b))
  expect(read(9, 10000)).toBeLessThan(12)
})

test('rendered PCM has exact length, progress and audible bars', async () => {
  const progress: number[] = []
  const url = await renderSong(n => progress.push(n), new AbortController().signal)
  const bytes = Buffer.from(url.split(',')[1]!, 'base64')
  expect(bytes.readUInt32LE(40)).toBe(duration * 44.1 * 2)
  expect(bytes.length).toBe(bytes.readUInt32LE(4) + 8)
  expect(progress.length).toBeGreaterThan(20)
  for (let i = 44; i < bytes.length; i += 176400) expect(bytes.subarray(i, i + 176400).some(v => v)).toBe(true)

  // Second differences weight power by (2 sin(pi f / rate))^4.
  // Above 5 kHz the weight is at least its value at 5 kHz.
  let energy = 0, roughness = 0, previous = 0, older = 0
  for (let i = 44; i < bytes.length; i += 2) {
    const sample = bytes.readInt16LE(i)
    energy += sample ** 2
    roughness += (sample - 2 * previous + older) ** 2
    older = previous
    previous = sample
  }
  const weight = (2 * Math.sin(Math.PI * 5000 / 44100)) ** 4
  expect(roughness / (energy * weight)).toBeLessThan(.01)
})

test('a missed hold cannot be rescued by pressing just before release', () => {
  const hold = charts.easy.find(n => n.hold)!
  const sim = createSim(song)
  const start = play(song, 'easy').filter(h => h.songMs < hold.songMs)
  record(sim, ['easy', 'ready', ...start])
  const end = hold.songMs + hold.hold
  sim.step({ lane: hold.lane, down: true, songMs: end - 50 })
  sim.step({ lane: hold.lane, down: false, songMs: end })
  sim.step({ songMs: end + song.windows.miss + 1 })
  expect(sim.events()).toEqual(['miss', 'miss'])
})

test('miss, hit, then silence exhausts life before the end', () => {
  const sim = createSim(song)
  record(sim, ['easy', 'ready', { songMs: charts.easy[1]!.songMs, lane: charts.easy[1]!.lane, down: true }] as const)
  expect(sim.state()).toMatchObject({ miss: 1, perfect: 1, health: 92 })
  sim.step({ songMs: duration })
  expect(sim.state()).toMatchObject({ health: 0, phase: 'failed', miss: 11 })
  expect(sim.state().songMs).toBeLessThan(duration)
})

test('large backwards seeks freeze until the source catches up', () => {
  const read = smoothSeek()
  const current = read(500, 500)
  expect(read(450, 516)).toBe(current)
  expect(read(520, 532)).toBeGreaterThan(current)
})
