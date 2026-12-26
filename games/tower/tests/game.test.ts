import { createQuadtree } from 'aiquadtreejs'
import { expect, test, vi } from 'vitest'
import * as ecs from 'aiecsjs'
import { hash } from '../../../src/core/hash'
import { record, replay } from '../../../src/core/replay'
import { play } from '../bot'
import { clock } from '../clock'
import { createSim, rangeBox, type Input } from '../sim'

vi.mock('aiecsjs', { spy: true })

test('campaign, every range and blast, snapshot continuation and replay', () => {
  let ranges = 0, blasts = 0
  const sim = createSim(false, (p, r, all, hits) => {
    if (r === 85) blasts++
    else ranges++
    const expected = all.filter(c => c.hp > 0 && Math.hypot(c.x - p.x, c.y - p.y) <= r)
    expect(hits.map(c => c.id).sort()).toEqual(expected.map(c => c.id).sort())
  })
  const inputs = play('campaign', sim)
  expect(sim.status()).toMatchObject({ phase: 'victory', map: 2, wave: 5 })
  expect(ranges).toBeGreaterThan(500)
  expect(blasts).toBeGreaterThan(50)
  const tape = record(createSim(), inputs)
  expect(tape.events).toEqual(sim.events())
  expect(tape.hash).toBe(hash(sim.state()))
  expect(tape.hash).toBe('c6a79ea0')
  expect(replay(createSim(), JSON.parse(JSON.stringify(tape)))).toEqual(tape)
  const changed = inputs.slice()
  changed[1] = { type: 'build', pad: 0, gun: 'frost' }
  expect(record(createSim(), changed).hash).not.toBe(tape.hash)
  const restored = createSim()
  let saved = 0
  for (const input of inputs) {
    restored.step(input)
    const { phase, time, map, wave } = restored.status()
    if (phase === 'wave' && time > 60 && saved === map * 5 + wave - 1) {
      const before = restored.state()
      if (before.creeps.length && before.shots.length) {
        restored.roundTrip()
        expect(restored.state()).toEqual(before)
        saved++
      }
    }
  }
  expect(saved).toBe(15)
  expect(restored.events()).toEqual(tape.events)
  expect(hash(restored.state())).toBe(tape.hash)
})

test.each(['empty', 'single'] as const)('%s loses and can retry', plan => {
  const sim = createSim()
  play(plan, sim)
  expect(sim.status()).toMatchObject({ phase: 'defeat', lives: 0, wave: plan === 'single' ? 2 : 1 })
  expect(sim.size()).toBe(0)
  sim.step('retry')
  expect(sim.status()).toMatchObject({ phase: 'building', wave: 0, gold: 120, lives: 6 })
})

test('refusals preserve hash, upgrades and resale pay once', () => {
  const sim = createSim()
  function reject(input: unknown) {
    const before = hash(sim.state())
    expect(sim.step(input)).toBeTruthy()
    expect(hash(sim.state())).toBe(before)
  }
  reject('start')
  sim.step('next')
  for (const pad of [-1, 6, 1.5, '0', NaN]) reject({ type: 'build', pad, gun: 'arrow' })
  reject({ type: 'build', pad: 0, gun: 'constructor' })
  reject({ type: 'upgrade', pad: 1 })
  sim.step({ type: 'build', pad: 0, gun: 'arrow' })
  reject({ type: 'build', pad: 0, gun: 'frost' })
  sim.step({ type: 'upgrade', pad: 0 })
  reject({ type: 'upgrade', pad: 0 })
  sim.step({ type: 'sell', pad: 0 })
  expect(sim.status().gold).toBe(97)
  reject({ type: 'sell', pad: 0 })
  sim.step('start')
  sim.step('tick')
  reject('start')
  reject('next')
  reject(null)
})

test('an orphan arrow expires even when a new imp takes its slot', () => {
  const add = vi.mocked(ecs.addComponent).mockClear()
  try {
    const sim = createSim()
    sim.step('next')
    for (const pad of [3, 4]) sim.step({ type: 'build', pad, gun: 'arrow' })
    sim.step('start')
    for (let i = 0; i < 120; i++) sim.step('tick')
    const before = sim.state()
    const orphan = before.shots.find(s => !before.creeps.some(c => c.id === s.target))!
    expect(orphan.target).toBe(2)
    sim.step('tick')
    const after = sim.state()
    const born = after.creeps.at(-1)!
    function slot(id: number) {
      const call = add.mock.calls.find(([, , , data]) => data && typeof data === 'object' && 'id' in data && data.id === id)!
      return ecs.getEntityIndex(call[1])
    }
    expect(slot(born.id)).toBe(slot(orphan.target))
    expect(born.hp).toBe(born.max)
    expect(after.shots.some(s => s.id === orphan.id)).toBe(false)
  } finally { add.mockClear() }
})

test('speed and pause preserve fractional time and orders', () => {
  const inputs: Input[] = ['next', 'start', { type: 'build', pad: 0, gun: 'arrow' }, ...Array<Input>(95).fill('tick')]
  const expected = record(createSim(), inputs)
  for (const speed of [1, 2, 4]) {
    const sim = createSim()
    const timer = clock(sim.step)
    sim.step('next')
    sim.step('start')
    timer.update(1)
    for (let i = 0; i < 100; i++) timer.update(0)
    sim.step(inputs[2])
    expect(timer.alpha(0, 0)).toBe(.25)
    for (let i = 0; i < 3; i++) timer.update(1)
    for (let i = 0; i < 94 * 4 / speed; i++) timer.update(speed)
    expect(hash(sim.state())).toBe(expected.hash)
    expect(sim.events()).toEqual(expected.events)
  }
})

test('even a fully upgraded lone arrow loses at every site', () => {
  for (let pad = 0; pad < 6; pad++) {
    const sim = createSim()
    sim.step('next')
    sim.step({ type: 'build', gun: 'arrow', pad })
    for (let wave = 1; wave <= 5 && sim.phase() === 'building'; wave++) {
      if (wave <= 2) expect(sim.step({ type: 'upgrade', pad })).toBeUndefined()
      sim.step('start')
      for (let t = 0; t < 1200 && sim.phase() === 'wave'; t++) sim.step('tick')
    }
    expect(sim.phase()).toBe('defeat')
    sim.dispose()
  }
})

test('frost refreshes without compounding, then expires', () => {
  const sim = createSim()
  sim.step('next')
  sim.step({ type: 'build', pad: 0, gun: 'frost' })
  sim.step('start')
  function advance(ticks: number) {
    for (let i = 0; i < ticks; i++) sim.step('tick')
    return sim.state().creeps[0]!
  }
  const first = advance(21)
  expect(first.slow).toBe(32)
  const second = advance(11)
  expect(second.slow).toBe(32)
  expect(second.distance - first.distance).toBe(27.5)
  sim.step({ type: 'sell', pad: 0 })
  const thawed = advance(32)
  expect(thawed.distance - second.distance).toBe(80)
  expect(advance(1).distance - thawed.distance).toBe(5)
})

test('all rates reach the same campaign hash through ordinary orders', () => {
  const inputs = play('campaign', createSim())
  for (const speed of [1, 2, 4]) {
    const sim = createSim()
    const timer = clock(sim.step)
    for (const input of inputs) {
      if (input === 'tick') {
        for (let i = 0; i < 4 / speed; i++) timer.update(speed)
      } else expect(sim.step(input)).toBeUndefined()
    }
    expect(hash(sim.state())).toBe('c6a79ea0')
    sim.dispose()
  }
})

test('arrow chooses the furthest traveller even when a later imp is closer', () => {
  const sim = createSim()
  sim.step('next')
  sim.step('start')
  for (let i = 0; i < 60; i++) sim.step('tick')
  sim.step({ type: 'build', gun: 'arrow', pad: 0 })
  sim.step('tick')
  const { creeps, shots } = sim.state()
  const [first, second] = creeps
  expect(first!.distance).toBeGreaterThan(second!.distance)
  expect(Math.abs(first!.x - 260)).toBeGreaterThan(Math.abs(second!.x - 260))
  expect(shots.map(p => p.target)).toEqual([first!.id])
  sim.dispose()
})

test('inclusive splash at both quadtree splits', () => {
  const tree = createQuadtree({ bounds: { x: 0, y: 0, width: 720, height: 600 }, maxObjects: 1 })
  const edge = { x: 360, y: 300, width: 0, height: 0 }
  tree.insert(edge)
  tree.insert({ ...edge, x: 50, y: 50 })
  for (const centre of [{ x: 275, y: 300 }, { x: 360, y: 215 }])
    expect(tree.retrieve(rangeBox(centre, 85))).toContain(edge)
  tree.dispose()
})
