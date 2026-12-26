import { movement } from '../controls'
import { createRng } from '../../../src/core/rng'
import { expect, test } from 'vitest'
import { hash } from '../../../src/core/hash'
import { record, replay } from '../../../src/core/replay'
import { expand, route, solve } from '../bot'
import { levels, tile, width } from '../levels'
import { camera, createSim, physics, type Input } from '../sim'
import { solutions } from '../solutions'

for (const [i,l] of levels.entries()) test(l.name + ' from spawn', () => {
  expect(l.span).toBeGreaterThan(width)
  const path = solve(i)
  expect(record(createSim(i),expand(path)).events).toContain('clear')
  expect(route(i)).toEqual(solutions[i])
  const sim = createSim(i)
  const tape = record(sim, expand(solutions[i]!))
  expect(tape.events).not.toContain('death')
  expect(tape.events).toContain('flag')
  expect(sim.state().phase).toBe(i === 3 ? 'finished' : 'cleared')
  expect(camera(l,sim.state())).toBe(l.span-width)
}, 60000)

test('solid wall before gate stops the same search', () => {
  const l = levels[0]!
  const i = Math.floor(l.goal.x/tile)-1
  const grid = l.grid.map(row => row.slice(0,i)+'#'+row.slice(i+1))
  expect(() => solve(0,[{ ...l,grid }])).toThrow('unreachable')
})

test('title through all four gates, including a stomp, survives serialisation', () => {
  const sim = createSim()
  expect(sim.state().phase).toBe('title')
  expect(solutions).toHaveLength(4)
  const inputs = solutions.flatMap(expand)
  const tape = record(sim,inputs)
  expect(sim.state()).toMatchObject({ level: 3, phase: 'finished' })
  expect(tape.events.filter(c => c === 'clear')).toHaveLength(4)
  expect(tape.events).toContain('stomp')
  expect(replay(createSim(),JSON.parse(JSON.stringify(tape)))).toEqual(tape)
  function trace(actions: Input[]) {
    const game = createSim()
    return hash(actions.map(a => { game.step(a); return game.state() }))
  }
  const total = trace(inputs)
  expect(trace(tape.inputs)).toBe(total)
  expect(trace(inputs.with(inputs.indexOf('rightJump'), 'left'))).not.toBe(total)
  inputs[inputs.length - 1] = 'pause'
  expect(record(createSim(),inputs).hash).not.toBe(tape.hash)
  console.log(tape.steps, tape.hash, total)
})

for (const [i,l] of levels.entries()) test(l.name + ' after a checkpoint death', () => {
  const sim = createSim(i)
  for (const a of expand(solutions[i]!)) {
    sim.step(a)
    if (sim.state().saved) break
  }
  const tape = record(sim,Array<Input>(300).fill('right'))
  expect(tape.events).toContain('death')
  const { coins } = sim.state()
  expect(coins).toBeGreaterThan(0)
  expect(sim.state().phase).toBe('dead')
  const retry = expand(route(i, () => 0, true))
  sim.step(retry.shift()!)
  expect(sim.state()).toMatchObject({ ...l.flag, coins, phase:'playing', vx:0, vy:0 })
  record(sim,retry)
  expect(sim.state().phase).toBe(i === 3 ? 'finished' : 'cleared')
})

test('pause freezes simulation', () => {
  const sim = createSim()
  sim.step('next')
  sim.step('rightJump')
  sim.step('pause')
  const paused = sim.state()
  expect(paused.phase).toBe('paused')
  sim.step('rightJump')
  expect(sim.state()).toEqual(paused)
  sim.step('pause')
  expect(sim.state().phase).toBe('playing')
})

test('coyote time, expiry, buffered landing and variable height', () => {
  const sim = createSim()
  sim.step('next')
  while (sim.state().grounded && sim.state().tick < 200) sim.step('right')
  expect(sim.state().grace).toBeGreaterThan(0)
  const late = sim.fork()
  for (let i=0;i<physics.grace;i++) late.step('idle')
  late.step('jump')
  expect(late.state().vy).toBeGreaterThan(0)
  sim.step('jump')
  expect(sim.state().vy).toBeLessThan(0)
  const short = sim.fork()
  for (let i=0;i<15;i++) { sim.step('jump'); short.step('idle') }
  expect(short.state().y).toBeGreaterThan(sim.state().y)
  const buffered = createSim()
  buffered.step('next')
  for (let i=0;i<40;i++) buffered.step('jump')
  buffered.step('idle')
  buffered.step('jump')
  expect(buffered.state().grounded).toBe(false)
  buffered.step('jump')
  expect(buffered.state().grounded).toBe(true)
  buffered.step('jump')
  expect(buffered.state().vy).toBeLessThan(0)
})

test('one-way ascent and landing, maximum speed contact, moving deck carries idle feet', () => {
  const sim = createSim()
  sim.step('next')
  const base = sim.state()
  const x = tile*9
  const l = levels[0]!
  const ledge = createSim(0,[{ ...l, start: { x,y:base.y } }])
  ledge.step('next')
  for (let i=0;i<22;i++) ledge.step('jump')
  expect(ledge.state().y).toBeLessThan(tile*7)
  for (let i=0;i<24;i++) ledge.step('idle')
  expect(ledge.state()).toMatchObject({ grounded:true,y:tile*7 })
  // Start above the map to attain terminal velocity before crossing the ledge.
  const high = createSim(0,[{ ...l,start:{x,y:-tile*4} }])
  high.step('next')
  for (let i=0;i<35;i++) high.step('idle')
  expect(high.state().vy).toBe(physics.terminal)
  for (let i=0;i<10;i++) high.step('idle')
  expect(high.state()).toMatchObject({ grounded:true,y:tile*7 })
  const ride = createSim(2)
  for (const a of expand(solutions[2]!)) {
    ride.step(a)
    if (ride.state().riding) break
  }
  expect(ride.state().riding).toBe(true)
  for (let i=0;i<10;i++) ride.step('idle')
  const start = ride.state()
  ride.step('idle')
  expect(start.vx).toBe(0)
  expect(ride.state().x-start.x).toBe(physics.ferrySpeed)
})

test('first route tolerates independent late key edges', () => {
  const inputs = expand(solutions[0]!)
  for (let i=2;i<inputs.length;i++) {
    if (inputs[i] === inputs[i-1]) continue
    for (let delay=1;delay<=5;delay++) {
      const sim = createSim()
      for (const a of inputs.slice().fill(inputs[i-1]!,i,i+delay)) sim.step(a)
      expect(sim.state().phase).toBe('cleared')
    }
  }
})

for (const [i,l] of levels.entries()) test(l.name + ' delayed position cues from spawn and flag', () => {
  for (const retry of [false, true]) {
    for (let ticks = 0; ticks <= 6; ticks++) route(i, () => ticks, retry)
    for (let seed = 0; seed < 100; seed++) {
      const rng = createRng(seed)
      route(i, () => Math.floor(rng.next() * 7), retry)
    }
  }
})

test('jump taps while moving', () => {
  expect(movement({held:['right'],pressed:['jump']})).toBe('rightJump')
})
