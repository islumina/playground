import {
  addComponent, createEntity, createWorld, defineObjectComponent, defineQuery, disposeWorld,
  forEachEntityIndexed, getWorldSize, resetWorld, type EntityId
} from 'aiecsjs'
import { withCommandBuffer } from 'aiecsjs/commands'
import { deserializeWorld, serializeWorld } from 'aiecsjs/serialize'
import { createRuntime, setup } from 'aifsmjs'
import { createQuadtree } from 'aiquadtreejs'

interface Point { x: number, y: number }

function path(...coords: [number, number][]) {
  let length = 0
  const nodes = coords.map(([x, y], i) => {
    if (i) {
      const [a, b] = coords[i - 1]!
      length += Math.abs(x - a) + Math.abs(y - b)
    }
    return { x, y, at: length }
  })
  return {
    nodes, length, position(distance: number) {
      const i = nodes.findIndex(p => p.at >= distance)
      const b = nodes[i]!, a = nodes[i - 1] ?? b
      const d = distance - a.at
      return { x: a.x + Math.sign(b.x - a.x) * d, y: a.y + Math.sign(b.y - a.y) * d }
    }
  }
}

function sites(...pairs: [number, number][]) {
  return pairs.map(([x, y]) => ({ x, y }))
}

export const levels = [
  {
    name: 'Pine Reach', land: 0x246454, leaf: 0x45916a,
    routes: [path([36, 110], [440, 110], [440, 300], [140, 300], [140, 500], [684, 500])],
    pads: sites([260, 205], [350, 205], [240, 400], [530, 220], [520, 410], [48, 380])
  },
  {
    name: 'Twin Tides', land: 0x23516b, leaf: 0x347d89,
    routes: [120, 480].map(y => path([36, 300], [170, 300], [170, y], [550, y], [550, 300], [684, 300])),
    pads: sites([260, 300], [460, 300], [360, 210], [360, 390], [82, 190], [638, 410])
  },
  {
    name: 'Ember Rise', land: 0x553757, leaf: 0x955068,
    routes: [path([36, 500], [260, 500], [260, 110], [470, 110], [470, 480], [610, 480], [610, 70], [684, 70])],
    pads: sites([365, 220], [365, 330], [540, 400], [165, 405], [170, 205], [540, 185])
  },
]
export const guns = {
  arrow: { price: 45, range: 220, delay: 8, damage: 12, speed: 38, colour: 0xffda73 },
  cannon: { price: 70, range: 215, delay: 22, damage: 23, speed: 23, colour: 0xff8658 },
  frost: { price: 50, range: 180, delay: 12, damage: 6, speed: 30, colour: 0x80edff },
}
export type Gun = keyof typeof guns
export const beasts = [
  { name: 'Imp', hp: 36, speed: 5, armour: 0 },
  { name: 'Dash', hp: 28, speed: 8, armour: 1 },
  { name: 'Guard', hp: 95, speed: 4, armour: 4 },
  { name: 'King', hp: 940, speed: 3, armour: 6 },
]
const waves = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1],
  [2, 0, 0, 2, 0, 0, 2, 0, 0, 2, 1, 1, 2, 2],
  [1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 2, 2],
  [2, 2, 0, 3, 0, 2, 1, 1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 1],
]


export type Input = 'next' | 'retry' | 'start' | 'tick' |
{ type: 'build', pad: number, gun: Gun } | { type: 'upgrade' | 'sell', pad: number }
interface Tower { gun: Gun, rank: number, ready: number }
interface Body extends Point { id: number, ox: number, oy: number }
interface Creep extends Body {
  kind: number, lane: number, distance: number, hp: number, max: number, slow: number, width: number, height: number
}
interface Shot extends Body { target: number, gun: Gun, damage: number }
const Beast = defineObjectComponent<Creep>(undefined, { key: 'tower.beast' })
const Missile = defineObjectComponent<Shot>(undefined, { key: 'tower.missile' })
const walkers = defineQuery([Beast]), missiles = defineQuery([Missile])
const flow = setup<{}, { type: 'enter' | 'launch' | 'rest' | 'clear' | 'win' | 'lose' }>().defineMachine({
  id: 'tower', initial: 'title', context: {},
  states: {
    title: { on: { enter: { target: 'building' } } },
    building: { on: { launch: { target: 'wave' } } },
    wave: { on: { rest: { target: 'building' }, clear: { target: 'cleared' }, win: { target: 'victory' }, lose: { target: 'defeat' } } },
    cleared: { on: { enter: { target: 'building' } } },
    victory: { on: { enter: { target: 'building' } } },
    defeat: { on: { enter: { target: 'building' } } },
  },
})
// Right-open boxes need room for a centre exactly on the far edge.
export function rangeBox(p: Point, r: number) {
  return { x: p.x - r, y: p.y - r, width: 2 * r + 1, height: 2 * r + 1 }
}

type Audit = (centre: Point, radius: number, all: readonly Creep[], hits: readonly Creep[]) => void
export function createSim(crowd = false, audit?: Audit) {
  const machine = createRuntime(flow, {})
  const phase = () => machine.getSnapshot().value
  let world = createWorld({ initialCapacity: crowd ? 4096 : 64 })
  const tree = createQuadtree<Creep>({ bounds: { x: 0, y: 0, width: 720, height: 600 }, maxObjects: 4 })
  const live = new Map<number, Creep>()
  const shots: { eid: EntityId, shot: Shot }[] = []
  const towers: (Tower | null)[] = []
  const blasts: (Point & { at: number })[] = []
  const cues: string[] = []
  let map = 0, wave = 0, time = 0, serial = 0, lives = 6, gold = 120, spawned = 0
  const level = () => levels[map]!
  // IDs in saved component data must survive slot compaction on restore.
  function spawn(kind: number, distance = 0) {
    const lane = spawned++ % level().routes.length
    const { x, y } = level().routes[lane]!.position(distance)
    const hp = Math.floor(beasts[kind]!.hp * (100 + map * 14 + wave * 8) / 100)
    const creep = { id: ++serial, x, y, ox: x, oy: y, kind, lane, distance, hp, max: hp, slow: 0, width: 0, height: 0 }
    addComponent(world, createEntity(world), Beast, creep)
    return creep
  }
  function fire(origin: Point, target: Creep, gun: Gun, rank: number) {
    const { x, y } = origin
    addComponent(world, createEntity(world), Missile, {
      id: ++serial, x, y, ox: x, oy: y,
      gun, target: target.id, damage: guns[gun].damage * rank
    })
  }
  function within(p: Point, r: number) {
    const hits = tree.retrieve(rangeBox(p, r))
      .filter(c => c.hp > 0 && (c.x - p.x) ** 2 + (c.y - p.y) ** 2 <= r * r)
    if (audit) audit(p, r, [...live.values()], hits)
    return hits
  }
  // Resolve simultaneous impacts in launch order, independent of ECS slot reuse.
  function collectShots() {
    shots.length = 0
    forEachEntityIndexed(world, missiles, (eid, i, col: Shot[]) => shots.push({ eid, shot: col[i]! }))
    shots.sort((a, b) => a.shot.id - b.shot.id)
  }
  function tick() {
    const pack = waves[wave - 1]!
    if (!crowd && spawned < pack.length && time % (wave === 1 ? 15 : 9) === 0) spawn(pack[spawned]!)
    time++
    while (blasts.length && time - blasts[0]!.at >= 7) blasts.shift()
    live.clear()
    tree.clear()
    forEachEntityIndexed(world, walkers, (_, i, col: Creep[]) => {
      const c = col[i]!, route = level().routes[c.lane]!
      c.distance += beasts[c.kind]!.speed * (c.slow ? .5 : 1)
      if (c.slow) c.slow--
      if (c.distance >= route.length) {
        c.hp = 0
        lives = Math.max(0, lives - (c.kind === 3 ? 6 : 1))
        cues.push('leak')
        return
      }
      c.ox = c.x
      c.oy = c.y
      Object.assign(c, route.position(c.distance))
      live.set(c.id, c)
      tree.insert(c)
    })
    collectShots()
    withCommandBuffer(world, cb => {
      for (const { eid, shot: s } of shots) {
        const target = live.get(s.target)
        if (target && target.hp > 0) {
          const dx = target.x - s.x, dy = target.y - s.y
          const fraction = guns[s.gun].speed / Math.sqrt(dx * dx + dy * dy)
          if (fraction < 1) {
            s.ox = s.x
            s.oy = s.y
            s.x += dx * fraction
            s.y += dy * fraction
            continue
          }
          const splash = s.gun === 'cannon'
          if (splash) {
            blasts.push({ x: target.x, y: target.y, at: time })
            cues.push('splash')
          }
          for (const c of splash ? within(target, 85) : [target]) {
            if (s.gun === 'frost') c.slow = 32
            c.hp -= Math.max(1, s.damage - beasts[c.kind]!.armour)
            if (c.hp <= 0) {
              gold += 5
              cues.push('kill')
            }
          }
        }
        cb.destroy(eid)
      }
      forEachEntityIndexed(world, walkers, (eid, i, col: Creep[]) => {
        const c = col[i]!
        if (c.hp <= 0) {
          live.delete(c.id)
          cb.destroy(eid)
        }
      })
    })
    if (crowd) {
      while (live.size < 2000) {
        const c = spawn(serial % 3, (serial * 71) % level().routes[0]!.length)
        live.set(c.id, c)
        tree.insert(c)
      }
      lives = 6
    }
    towers.forEach((t, i) => {
      if (!t || t.ready > time || (crowd && getWorldSize(world) >= 2500)) return
      const p = level().pads[i]!, gun = guns[t.gun]
      let first: Creep | undefined
      for (const c of within(p, gun.range)) {
        if (!first || c.distance > first.distance || (c.distance === first.distance && c.id < first.id)) first = c
      }
      if (first) {
        fire(p, first, t.gun, t.rank)
        t.ready = time + gun.delay
      }
    })
    if (crowd) {
      const targets = [...live.values()]
      while (getWorldSize(world) < 2500) {
        fire(level().pads[serial % 6]!, targets[(serial * 17) % 2000]!, serial % 40 ? 'arrow' : 'cannon', 1)
      }
    } else if (!lives || (!live.size && spawned === pack.length)) {
      resetWorld(world)
      tree.clear()
      live.clear()
      shots.length = blasts.length = 0
      const type = !lives ? 'lose' : wave < 5 ? 'rest' : map === 2 ? 'win' : 'clear'
      machine.send({ type })
      cues.push(type)
      if (lives) gold += 30
    }
  }

  function order(input: unknown): string | undefined {
    const mode = phase()
    if (input === 'tick') {
      if (mode === 'wave') tick()
      return
    }
    if (input === 'next' || input === 'retry') {
      if (input === 'next' ? mode !== 'title' && mode !== 'cleared' : mode !== 'defeat' && mode !== 'victory') return 'Map unavailable'
      if (mode === 'cleared') map++
      if (mode === 'victory') map = 0
      wave = time = serial = spawned = 0
      gold = 120
      lives = 6
      towers.length = level().pads.length
      towers.fill(null)
      machine.send({ type: 'enter' })
      cues.push('enter')
      return
    }
    if (input === 'start') {
      if (mode !== 'building') return 'Cannot start now'
      spawned = 0
      wave++
      time = 0
      for (const t of towers) if (t) t.ready = 0
      machine.send({ type: 'launch' })
      cues.push('launch')
      return
    }
    if (mode !== 'building' && mode !== 'wave') return 'Map inactive'
    if (!input || typeof input !== 'object' || !('pad' in input) || !('type' in input)) return 'Unknown order'
    const { pad, type } = input
    if (typeof pad !== 'number' || !Number.isInteger(pad) || pad < 0 || pad >= towers.length) return 'Invalid site'
    const tower = towers[pad]
    if (type === 'build') {
      if (tower) return 'Site occupied'
      if (!('gun' in input) || (input.gun !== 'arrow' && input.gun !== 'cannon' && input.gun !== 'frost')) return 'Invalid tower'
      const price = guns[input.gun].price
      if (price > gold) return 'Need more gold'
      gold -= price
      towers[pad] = { gun: input.gun, rank: 1, ready: time }
    } else {
      if (!tower) return 'Empty site'
      const price = guns[tower.gun].price
      if (type === 'upgrade') {
        if (tower.rank >= 3) return 'Maximum rank'
        if (gold < price) return 'Need more gold'
        gold -= price
        tower.rank++
      } else if (type === 'sell') {
        gold += Math.floor(price * tower.rank * .75)
        towers[pad] = null
      } else return 'Unknown order'
    }
    cues.push(type)
  }
  function step(input: unknown) {
    const reason = order(input)
    if (reason) cues.push('Refused: ' + reason)
    return reason
  }
  if (crowd) {
    step('next')
    step({ type: 'build', gun: 'cannon', pad: 0 })
    step({ type: 'build', gun: 'arrow', pad: 1 })
    step('start')
    tick()
    cues.length = 0
  }
  function status() {
    return { phase: phase(), map, wave, time, gold, lives, serial, spawned, towers: towers.map(t => t && { ...t }) }
  }
  function state() {
    const creeps: Creep[] = []
    forEachEntityIndexed(world, walkers, (_, i, col: Creep[]) => creeps.push({ ...col[i]! }))
    collectShots()
    return { ...status(), creeps: creeps.sort((a, b) => a.id - b.id), shots: shots.map(s => ({ ...s.shot })), blasts: blasts.map(b => ({ ...b })) }
  }
  return {
    step, state, status, phase, events: () => cues.splice(0), size: () => getWorldSize(world),
    roundTrip() {
      const restored = deserializeWorld(serializeWorld(world))
      disposeWorld(world)
      world = restored
    },
    dispose() { tree.dispose(); disposeWorld(world); machine.dispose() },
  }
}
export type State = ReturnType<ReturnType<typeof createSim>['state']>
