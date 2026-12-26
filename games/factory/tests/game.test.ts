import { test, expect } from 'vitest'
import { record, replay } from '../../../src/core/replay'
import { hash } from '../../../src/core/hash'
import { advanceClock, createSim, type Input } from '../sim'
import { play } from '../bot'

test('four shipments, replay and a missing saw', () => {
  const sim = createSim(), tape = record(sim, play())
  expect(sim.frame().phase).toBe('won')
  expect(tape.events.filter(c => c === 'ship')).toHaveLength(24)
  expect(replay(createSim(), tape)).toEqual(tape)
  tape.inputs[2] = { action:'Belt', at:12 }
  expect(replay(createSim(), tape).hash).not.toBe(tape.hash)
  const slow = createSim()
  record(slow, play(false))
  expect(slow.frame().phase).toBe('lost')
})

test('snapshot restores an edited live graph, cargo, clock and history', () => {
  const sim = createSim(), tape = play()
  const end = tape.findIndex(i => typeof i === 'object' && i.at === 16) + 90
  record(sim,tape.slice(0,end))
  expect(sim.frame().cargo.length).toBeGreaterThan(1)
  sim.step('save')
  const before = hash(sim.state())
  const run = () => record(sim,tape.slice(end))
  const result = run()
  expect(result.hash).toBe(record(createSim(),tape).hash)
  expect(sim.frame().phase).toBe('won')
  sim.step('next')
  sim.step('load')
  expect(hash(sim.state())).toBe(before)
  expect(run()).toEqual(result)
})

test('pause, speed and unrestricted undo, redo, branch', () => {
  const sim = createSim(), fast = createSim()
  const edits: Input[] = ['next',{at:11,action:'Belt'}, ...Array<Input>(301).fill({at:11,action:'Rotate'}),{at:11,action:'Remove'}]
  record(sim,edits)
  for (let i=1;i<edits.length;i++) sim.step('undo')
  expect(sim.frame().machines[11]).toBeNull()
  for (let i=1;i<edits.length;i++) sim.step('redo')
  expect(sim.frame().machines[11]).toBeNull()
  sim.step('undo')
  expect(sim.frame().machines[11]?.dir).toBe(1)
  sim.step({at:11,action:'Saw'})
  expect(sim.frame().canRedo).toBe(false)
  for (const game of [sim,fast]) record(game,['restart',...play().slice(1,5)])
  sim.step('run')
  const frozen = hash(sim.state())
  record(sim,Array<Input>(50).fill('tick'))
  expect(hash(sim.state())).toBe(frozen)
  sim.step('run')
  for (let i=0;i<180;i++) advanceClock(1,sim.step)
  for (let i=0;i<45;i++) advanceClock(4,fast.step)
  expect(hash(sim.state())).toBe(hash(fast.state()))
})

test('a full belt blocks the next load, even after six late ticks', () => {
  const sim = createSim()
  record(sim,['next',{at:11,action:'Belt'},'run',...Array<Input>(100).fill('tick')])
  expect(sim.frame().cargo.map(c=>c.at)).toEqual([11,10])
  record(sim,[{at:12,action:'Saw'},{at:13,action:'Belt'},...Array<Input>(200).fill('tick')])
  expect(sim.frame().phase).toBe('clear')
  const delayed = play().flatMap(i=> i==='tick' ? [i] : [...Array<Input>(6).fill('tick'),i])
  const game = createSim()
  record(game,delayed)
  expect(game.frame().phase).toBe('won')
})
