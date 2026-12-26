import { movement } from '../controls'
import { levels } from '../levels'
import { expect, test } from 'vitest'
import { session } from '../ghost'
import { hash } from '../../../src/core/hash'
import { farFirst, track } from '../road'
import { record, replay } from '../../../src/core/replay'
import { drive } from '../bot'
import { brake, createSim, gas, halfCar, right } from '../sim'

test('three finishes, deterministic replay and one changed braking input', () => {
  const sim = createSim()
  const run = record(sim, drive())
  expect(sim.phase()).toBe('won')
  expect(replay(createSim(), run)).toEqual(run)
  run.inputs[run.steps-2] = brake
  expect(replay(createSim(), run).hash).not.toBe(run.hash)
})

test('full throttle without steering loses', () => {
  const sim = createSim()
  const run = record(sim, drive(false))
  expect(run.events.some(e => e.type === 'crash')).toBe(true)
  expect(sim.phase()).toBe('lost')
})


test('best inputs drive an independent car to the same hash in every stage', () => {
  const sim = session(), tape = drive()
  const finishes: string[] = []
  for (const input of tape) {
    sim.step(input)
    if (['cleared','won'].includes(sim.phase())) {
      const state = sim.state()
      expect(sim.bestTicks(state.stage)).toBe(state.tick)
      finishes.push(hash(state))
    }
  }
  expect(finishes).toHaveLength(3)
  for (const input of tape) {
    sim.step(input)
    if (['cleared','won'].includes(sim.phase())) expect(hash(sim.ghost())).toBe(finishes.shift())
  }
  expect(finishes).toHaveLength(0)
  sim.dispose()
})

test('overlapping cars draw far first, contact width matches the road scale and crests occlude', () => {
  const camera = track(0)(0,0)
  const near = camera.point(0), far = camera.point(1)
  expect(near.y-far.y).toBeLessThan(80*far.k)
  expect([{z:0},{z:1}].sort(farFirst)).toEqual([{z:1},{z:0}])
  expect(camera.point(1,2*halfCar).x-far.x).toBeCloseTo(2*350*far.k*halfCar/1000)
  expect(camera.visible(1)).toBe(true)
  expect(Array.from({length:220},(_,i)=>i+1).some(z=>!camera.visible(z))).toBe(true)
})

test('standing start, three timed signals, off-road drag and a fresh retry', () => {
  const sim = createSim()
  sim.step('start')
  const grid = sim.state()
  for (let i=0;i<179;i++) sim.step(gas)
  expect(sim.phase()).toBe('countdown')
  expect(sim.state().cars).toEqual(grid.cars)
  sim.step(gas)
  expect(sim.events().map(e=>e.type)).toEqual(['count','count','count','go'])
  for (let i=0;i<150;i++) sim.step(gas|right)
  const car = sim.state().cars[0]!
  expect(car.x).toBeGreaterThan(1000)
  expect(car.speed).toBeLessThan(30)
  for (let i=150;i<2400;i++) sim.step(0)
  expect(sim.phase()).toBe('lost')
  sim.step('start')
  expect(sim.state()).toEqual(grid)
  sim.dispose()
})

test('qualifies with 0 to 6 ticks of steering delay for 100 seeds',()=>{
  for(let seed=1;seed<=100;seed++) {
    const sim=createSim()
    for(const input of drive(true,seed)) sim.step(input)
    expect(sim.phase(),`seed ${seed}, stage ${sim.state().stage+1}`).toBe('won')
    sim.dispose()
  }
},60000)

test('gas alone misses the place requirement on every track',()=>{
  for(const [index,level] of levels.entries()) {
    const sim=createSim(index)
    sim.step('start')
    for(let i=0;i<2580;i++) sim.step(gas)
    expect(sim.state().rank,level.name).toBeGreaterThan(level.goal)
    expect(sim.phase()).toBe('lost')
    sim.dispose()
  }
})

test('combined pedals', () => {
  expect(movement({held:['main','left'],pressed:[]})).toBe(5)
})
