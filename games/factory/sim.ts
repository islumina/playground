import { addComponent, createEntity, createWorld, defineObjectComponent, destroyWorld, getComponent, removeComponent, setComponent, type EntityId } from 'aiecsjs'
import { onAdd, onRemove, onSet } from 'aiecsjs/observers'
import { addRelation, defineRelation, getRelationTargets, removeRelation } from 'aiecsjs/relations'
import { fromJSON, toJSON } from 'aiecsjs/serialize'
import { levels, tools, type Good, type Level, type Machine } from './levels'

export const actions = [...tools, 'Rotate', 'Remove'] as const
const commands = ['next','run','tick','undo','redo','restart','save','load'] as const
type Edit = { at: number, action: typeof actions[number] }
export type Input = typeof commands[number] | Edit
export function valid(i: unknown): i is Input {
  return commands.some(c => c === i) || (!!i && typeof i === 'object' && 'at' in i && 'action' in i &&
    typeof i.at === 'number' && Number.isInteger(i.at) && i.at >= 0 && i.at < 25 && actions.some(a => a === i.action))
}

const Station = defineObjectComponent<Machine>(undefined, { key: 'tidemill.station' })
const feeds = defineRelation({ exclusive: true }), rides = defineRelation({ exclusive: true })
type Change = { at: number, before: Machine | null, after: Machine | null }
type Cargo = { good: Good, age: number, slot: number }
type Phase = 'title' | 'building' | 'running' | 'paused' | 'clear' | 'won' | 'lost'
export const limit = 30 * 45, cycle = 24

function neighbour(level: Level, at: number, m: Machine) {
  const step = [1,5,-1,-5][m.dir]!
  const mid = at + step, end = m.kind === 'Crane' ? mid + step : mid
  if (Math.abs(end % 5 - at % 5) > 2 || (level.heights[end] ?? -1) < 0) return -1
  if (m.kind === 'Crane') return level.heights[mid] === -1 ? end : -1
  return level.heights[end] === level.heights[at]! + Number(m.kind === 'Lift') ? end : -1
}

function initial(level: number, phase: Phase) {
  return { level, phase, time: 0, planks: 0, bricks: 0, cargo: [] as Cargo[],
    undo: [] as Change[], redo: [] as Change[] }
}

export function advanceClock(speed: number, advance: (i: Input) => void) {
  for (let j=0;j<speed;j++) advance('tick')
}

export function createSim() {
  let s = initial(0, 'title')
  let world = createWorld({ initialCapacity: 64 })
  // No entity is ever destroyed: the snapshot keeps this dense allocation order.
  const cells = Array.from({ length: 25 }, () => createEntity(world))
  const slots = cells.map(() => createEntity(world))
  const machines = cells.map((): Machine | null => null)
  const targets = cells.map(() => -1)
  const cues: string[] = []
  const level = () => levels[s.level]!
  function edge(source: EntityId, rel: typeof feeds) {
    const id = getRelationTargets(world, source, rel)[0]
    return id === undefined ? -1 : cells.indexOf(id)
  }
  function location(c: Cargo) { return edge(slots[c.slot]!, rides) }
  function rebuild() {
    machines.forEach((m, i) => {
      const dest = m && m.kind !== 'Port' ? neighbour(level(), i, m) : -1
      const source = cells[i]!, old = edge(source, feeds)
      const next = machines[dest]
      if (next && next.kind !== 'Wood' && next.kind !== 'Clay') addRelation(world, source, feeds, cells[dest]!)
      else if (old >= 0) removeRelation(world, source, feeds, cells[old]!)
      targets[i] = edge(source, feeds)
    })
  }
  function observe() {
    onAdd(world, Station, rebuild)
    onRemove(world, Station, rebuild)
    onSet(world, Station, rebuild)
  }
  function place(at: number, m: Machine | null) {
    const was = machines[at]
    machines[at] = m
    if (!m && was) removeComponent(world, cells[at]!, Station)
    if (m) (was ? setComponent : addComponent)(world, cells[at]!, Station, m)
    s.cargo = s.cargo.filter(c => location(c) !== at)
  }
  function start(index: number, phase: Phase) {
    s = initial(index, phase)
    machines.forEach((_, i) => place(i, level().fixed.get(i) ?? null))
  }
  observe()
  start(0, 'title')

  function snapshot() {
    return { data: structuredClone(s), world: toJSON(world), positions: s.cargo.map(location) }
  }
  let saved: ReturnType<typeof snapshot> | undefined
  function restore(save: ReturnType<typeof snapshot>) {
    destroyWorld(world)
    world = fromJSON(save.world)
    s = structuredClone(save.data)
    cells.forEach((id, i) => {
      const m = getComponent(world, id, Station)
      const kind = m && typeof m === 'object' && 'kind' in m ?
        ([...tools,'Port','Wood','Clay'] as const).find(k => k === m.kind) : undefined
      machines[i] = kind && m && typeof m === 'object' && 'dir' in m && typeof m.dir === 'number'
        ? { kind, dir: m.dir } : null
    })
    s.cargo.forEach((c, i) => addRelation(world, slots[c.slot]!, rides, cells[save.positions[i]!]!))
    observe()
    rebuild()
  }
  function tick() {
    if (s.phase !== 'running') return
    const l = level()
    if (s.time++ % 48 === 0) {
      for (const [at, { kind }] of l.fixed) {
        if (kind !== 'Wood' && kind !== 'Clay' || s.cargo.some(c => location(c) === at)) continue
        const slot = slots.findIndex((_, i) => !s.cargo.some(c => c.slot === i))
        addRelation(world, slots[slot]!, rides, cells[at]!)
        s.cargo.push({ slot, good: kind, age: 0 })
      }
    }
    const occupied = new Set(s.cargo.map(location))
    s.cargo = s.cargo.filter(c => {
      const at = location(c), m = machines[at]!
      c.age = Math.min(cycle, c.age + 1)
      if (c.age === cycle / 2) {
        if (m.kind === 'Saw' && c.good === 'Wood') c.good = 'Plank'
        if (m.kind === 'Kiln' && c.good === 'Clay') c.good = 'Brick'
      }
      const to = targets[at]!
      if (c.age < cycle || to < 0 || occupied.has(to)) return true
      if (machines[to]?.kind === 'Port') {
        if (c.good === 'Plank' && s.planks < l.planks) s.planks++
        else if (c.good === 'Brick' && s.bricks < l.bricks) s.bricks++
        else { cues.push('reject'); return false }
        cues.push('ship')
        return false
      }
      occupied.add(to)
      addRelation(world, slots[c.slot]!, rides, cells[to]!)
      c.age = 0
      return true
    })
    if (s.planks === l.planks && s.bricks === l.bricks) {
      s.phase = s.level === levels.length - 1 ? 'won' : 'clear'
      cues.push('win')
    } else if (s.time >= limit) { s.phase = 'lost'; cues.push('loss') }
  }
  function step(i: Input) {
    cues.length = 0
    if (i === 'tick') return tick()
    if (i === 'load' && saved) { restore(saved); cues.push('load'); return }
    if (i === 'restart' || i === 'next') {
      if (i === 'next' && ['running','paused','building'].includes(s.phase)) return
      start(i === 'restart' ? s.level : s.phase === 'won' ? 0 : s.level + Number(s.phase === 'clear'), 'building')
    } else {
      if (!['running','paused','building'].includes(s.phase)) return
      if (i === 'run') s.phase = s.phase === 'running' ? 'paused' : 'running'
      else if (i === 'save') { saved = snapshot(); cues.push('save'); return }
      else if (i === 'undo' || i === 'redo') {
        const change = s[i].pop()
        if (!change) return
        s[i === 'undo' ? 'redo' : 'undo'].push(change)
        place(change.at, i === 'undo' ? change.before : change.after)
      } else if (typeof i === 'object') {
        const { at, action } = i, before = machines[at]!
        if (level().fixed.has(at) || level().heights[at]! < 0 ||
            (!before && (action === 'Remove' || action === 'Rotate'))) { cues.push('error'); return }
        const after = action === 'Remove' ? null : action === 'Rotate' ?
          { kind: before!.kind, dir: (before!.dir + 1) % 4 } : { kind: action, dir: 0 }
        if (before?.kind === after?.kind && before?.dir === after?.dir) return
        s.undo.push({ at, before, after })
        s.redo.length = 0
        place(at, after)
      } else return
    }
    cues.push('click')
  }
  function frame() {
    return { level: s.level, phase: s.phase, time: s.time, bricks: s.bricks, planks: s.planks,
      machines: machines.slice(), targets: targets.slice(), cargo: s.cargo.map(c => ({ ...c, at: location(c) })),
      canUndo: !!s.undo.length, canRedo: !!s.redo.length }
  }
  return { step, frame, hasSave: () => !!saved, events: () => cues, state: () => structuredClone({ ...s, ...frame() }),
    dispose: () => destroyWorld(world) }
}
export type Frame = ReturnType<ReturnType<typeof createSim>['frame']>
