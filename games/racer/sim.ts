import { addComponent, createEntity, createWorld, defineComponent, defineQuery, forEachEntityIndexed, Types } from 'aiecsjs'
import { createRuntime, setup } from 'aifsmjs'
import { createScheduler } from 'aifsmjs/timer'
import { createEmitter } from 'aieventjs'
import { bend, levels } from './levels'

export const left = 1, right = 2, gas = 4, brake = 8
export function isInput(input: unknown): input is Input {
  return input === 'start' || typeof input === 'number' && Number.isInteger(input) && input >= 0 && input <= 15
}
export type Input = 'start' | number
const flow = setup<{}, { type: 'start' | 'go' | 'lose' | 'pass' | 'win' }>().defineMachine({
  id: 'coast', initial: 'title', context: {},
  states: {
    title: { on: { start: { target: 'countdown' } } },
    countdown: { on: { go: { target: 'racing' } } },
    racing: { on: { lose: { target: 'lost' }, pass: { target: 'cleared' }, win: { target: 'won' } } },
    lost: { on: { start: { target: 'countdown' } } },
    cleared: { on: { start: { target: 'countdown' } } },
    won: { on: { start: { target: 'countdown' } } },
  },
})

const Car = defineComponent({ x: Types.i32, z: Types.i32, speed: Types.i32, id: Types.i32 })
const cars = defineQuery([Car])
type Cue = 'count' | 'go' | 'crash' | 'pass' | 'win' | 'lose'
export const halfCar = 145

// Longitudinal units are sixtieths of a metre. Lateral units are thousandths of a half-road.
export function createSim(initial = 0) {
  const machine = createRuntime(flow, {})
  const phase = () => machine.getSnapshot().value
  const bus = createEmitter<Record<Cue, number>>()
  const log: { type: Cue, tick: number }[] = []
  bus.on('*', (type, tick) => log.push({ type, tick }))
  let stage = initial, tick = 0, countdown = 0, rank = 4, stun = 0, keys = 0
  let due = 0, fire: (() => void) | undefined
  const timer = createScheduler({
    setTimeout(fn, ms) { due = Math.round(ms * .06); fire = fn },
    clearTimeout() { fire = undefined },
  })
  function count() {
    bus.emit('count', countdown)
    timer.after(1000, () => {
      if (countdown) count()
      else {
        machine.send({ type: 'go' })
        bus.emit('go', tick)
      }
    })
  }
  const world = createWorld({ initialCapacity: 16 })
  for (let id = 0; id < 12; id++) addComponent(world, createEntity(world), Car, { id })
  function grid() {
    forEachEntityIndexed(world, cars, (_, i, c) => {
      const id = c.id[i]!
      c.x[i] = [0,-810,810,-740][id] ?? (id % 2 ? 820 : -820)
      c.z[i] = (id < 4 ? id * 9 : 120 + (id - 4) * 103) * 60
      c.speed[i] = id < 4 ? 0 : 14 + id % 4 * 3
    })
  }
  grid()
  function positions() {
    const list: { id: number, x: number, z: number, speed: number }[] = []
    forEachEntityIndexed(world, cars, (_, i, c) => {
      const id = c.id[i]!
      list[id] = { id, x: c.x[i]!, z: c.z[i]!, speed: c.speed[i]! }
    })
    return list
  }
  function step(input: unknown) {
    if (!isInput(input)) return
    if (input === 'start') {
      if (phase() === 'countdown' || phase() === 'racing') return
      if (phase() === 'cleared') stage++
      if (phase() === 'won') stage = 0
      grid()
      tick = stun = keys = 0
      rank = 4
      countdown = 180
      machine.send({ type: 'start' })
      count()
      return
    }
    if (phase() === 'countdown') {
      countdown--
      if (--due <= 0) fire?.()
      return
    }
    if (phase() !== 'racing') return
    tick++
    keys = input
    if (stun) stun--
    forEachEntityIndexed(world, cars, (_, i, c) => {
      const id = c.id[i]!, z = c.z[i]!, curve = bend(stage, z / 60)
      let v = c.speed[i]!
      if (!id) {
        const off = Math.abs(c.x[i]!) > 1000
        const accel = keys & brake ? -3 : off && v > 24 ? -2 : keys & gas ? +(tick % 2 === 0) : -1
        v = stun > 38 ? 8 : Math.max(0, Math.min(60, v + accel))
        const steer = +(!!(keys & right)) - +(!!(keys & left))
        const dx = steer * Math.min(24, v * 2) - Math.round(curve * v * v / 1800)
        c.x[i] = Math.max(-1350, Math.min(1350, c.x[i]! + dx))
      } else if (id < 4) {
        // Sprinter, late charger and apex hunter.
        const target = id === 1 ? 34 : id === 2 ? (tick < 480 ? 31 : 36) : curve ? 32 : 38
        v = Math.min(target, v + +(id === 1 || tick % 2 === 0))
        if (id === 3) c.x[i] = c.x[i]! + Math.max(-9, Math.min(9, -740 + curve * 15 - c.x[i]!))
      }
      c.speed[i] = v
      c.z[i] = z + v
    })
    const [player, ...others] = positions()
    rank = 1
    for (const car of others) {
      if (car.id < 4 && car.z > player!.z) rank++
      if (!stun && Math.abs(car.z - player!.z) < 240 && Math.abs(car.x - player!.x) < halfCar * 2) {
        stun = 72
        bus.emit('crash', tick)
      }
    }
    const level = levels[stage]!
    if (player!.z >= level.length * 60 || tick >= 2400) {
      const type = rank > level.goal || player!.z < level.length * 60 ? 'lose' : stage === 2 ? 'win' : 'pass'
      machine.send({ type })
      bus.emit(type, tick)
    }
  }
  return {
    step, phase,
    state: () => ({ phase: phase(), stage, tick, countdown, rank, keys, stun, cars: positions() }),
    events: () => log.splice(0),
    dispose() { timer.cancelAll(); machine.dispose(); bus.dispose() },
  }
}
export type State = ReturnType<ReturnType<typeof createSim>['state']>
