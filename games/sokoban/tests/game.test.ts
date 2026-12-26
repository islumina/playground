import { bindings } from '../controls'
import { expect, test } from 'vitest'
import { hash } from '../../../src/core/hash'
import { createRng } from '../../../src/core/rng'
import { record, replay } from '../../../src/core/replay'
import { solve } from '../bot'
import { levels } from '../levels'
import { decode, encode } from '../save'
import { createSim, directions, type Input } from '../sim'

test('minimum pushes and a complete title-to-finish replay', () => {
  const sim = createSim()
  expect(sim.state().phase).toBe('title')
  expect(levels.length).toBeGreaterThanOrEqual(8)
  const inputs: Input[] = []
  for (const [i, level] of levels.entries()) {
    const { path, pushes } = solve(level)
    console.log(level.name, pushes)
    expect(pushes).toBe(level.par)
    const moves: Input[] = ['next', ...path]
    inputs.push(...moves)
    record(sim, moves)
    expect(sim.state()).toMatchObject({
      level: i, pushes, moves: path.length, phase: i === levels.length - 1 ? 'finished' : 'cleared',
    })
  }
  const tape = record(createSim(), inputs)
  expect(tape.hash).toBe(hash(sim.state()))
  expect(replay(createSim(), JSON.parse(JSON.stringify(tape)))).toEqual(tape)
  const changed = inputs.slice()
  changed[changed.length - 1] = 'undo'
  expect(replay(createSim(), { inputs: changed }).hash).not.toBe(tape.hash)
})

test('undo and redo every random walk, including pushes and restarts', () => {
  const rng = createRng(0)
  for (const i of levels.keys()) {
    const sim = createSim(i)
    sim.step('next')
    const current = () => hash(sim.state())
    const hashes = [current()]
    for (let j = 0; j < 400; j++) {
      sim.step(j % 40 === 39 ? 'restart' : directions[Math.floor(rng.next() * 4)]!)
      if (sim.events().some(e => e !== 'start')) hashes.push(current())
    }
    expect(hashes.length).toBeGreaterThan(100)
    for (const expected of hashes.slice(0, -1).reverse()) {
      sim.step('undo')
      expect(current()).toBe(expected)
    }
    for (const expected of hashes.slice(1)) {
      sim.step('redo')
      expect(current()).toBe(expected)
    }
    sim.dispose()
  }
})

test('undo across clear, discard a branch and recover from a dead end', () => {
  const sim = createSim()
  record(sim, ['next', 'right', 'right'] as const)
  const cleared = hash(sim.state())
  sim.step('undo')
  expect(sim.state().phase).toBe('playing')
  sim.step('redo')
  expect(hash(sim.state())).toBe(cleared)
  record(sim, ['undo', 'restart', 'redo'] as const)
  expect(sim.state().moves).toBe(0)
  record(sim, ['down', 'right', 'up', 'up'] as const)
  expect(sim.state().crates).toEqual([11])
  expect(sim.state().phase).toBe('playing')
  record(sim, ['restart', ...solve(levels[0]!).path] as const)
  expect(hash(sim.state())).toBe(cleared)
})

test('save bounds and version', () => {
  for (let i = 0; i <= levels.length; i++) expect(decode(encode(i))).toBe(i)
  for (const raw of [null, {}, 'null', 'x', '[]', '{"version":2,"level":2}', '{"version":1,"level":"2"}',
    encode(-1), encode(1.2), encode(9), ' '.repeat(200) + encode(2)]) expect(decode(raw)).toBe(0)
})

test('a new move discards the undone push', () => {
  const sim = createSim()
  record(sim, ['next', 'right', 'undo', 'down'] as const)
  const branch = sim.state()
  expect(branch).toMatchObject({ moves: 1, pushes: 0 })
  sim.step('redo')
  expect(sim.state()).toEqual(branch)
  expect(sim.events()).toEqual([])
})

for (const code of ['KeyZ','KeyY'] as const) test(`${code} repeats while held`, () => {
  expect(bindings.repeat).toContain(bindings.keys[code])
})
