import { createRuntime, setup } from 'aifsmjs'
import { createRng } from '../../src/core/rng'
import { cell, cells, isPlace, partner, rocks, size, wrap, x, y, type Place } from './places'

export const directions = ['up','right','down','left'] as const
export type Direction = typeof directions[number]
export type Action = Direction | Place | 'start'
export type Input = readonly Action[]
const isDirection = (a:unknown):a is Direction => directions.some(d => d === a)
export function valid(value: unknown): value is Input {
  if (!Array.isArray(value)) return false
  for (const a of value) if (a !== 'start' && !isPlace(a) && !isDirection(a)) return false
  return true
}

const flow = setup<{}, { type:'start' | 'end' | 'select' }>().defineMachine({
  id:'snake', initial:'title', context:{},
  states:{
    title:{ on:{ start:{ target:'playing' } } },
    playing:{ on:{ end:{ target:'over' } } },
    over:{ on:{ start:{ target:'playing' }, select:{ target:'title' } } },
  },
})
const kinds = ['scissors','magnet','skull'] as const
type Kind = typeof kinds[number]
type Reason = 'wall' | 'rock' | 'self' | 'full'
type Cue = 'start' | 'food' | 'gold' | 'item' | Reason
type Timed = { at:number, left:number }
export const second = 3000
export const level = (score:number) => 1 + Math.floor(score / 50)
export const interval = (score:number) => Math.max(150, 450 - (level(score) - 1) * 30)
const delta = { up:[0,-1], right:[1,0], down:[0,1], left:[-1,0] } as const

export function board(place:Place, seed:number) {
  const s = {
    place, seed, rng:seed, body:[210,230,250], tail:-1, heading:'up' as Direction, queue:Array<Direction>(),
    score:0, elapsed:0, food:-1, gold:null as Timed | null, item:null as (Timed & { kind:Kind }) | null,
    magnet:0, skull:0, reason:null as Reason | null, waiting:false,
  }
  s.food = spawn(s)
  return s
}
type Board = ReturnType<typeof board>

function random(s:Board):number {
  const rng = createRng(s.rng)
  const n = rng.next()
  s.rng = rng.state
  return n
}
function free(s:Board, p:number):boolean {
  return p !== s.food && p !== s.gold?.at && p !== s.item?.at && !s.body.includes(p) &&
    !rocks[s.place].includes(p) && partner(s.place,p) === p
}
function spawn(s:Board):number {
  const options = cells.filter(p => free(s,p))
  return options[Math.floor(random(s) * options.length)] ?? -1
}

function pull(s:Board, head:number) {
  const distance = (d:number) => s.place === 'space' ? wrap(d + 10) - 10 : d
  const dx = distance(x(head) - x(s.food)), dy = distance(y(head) - y(s.food))
  if (Math.max(Math.abs(dx),Math.abs(dy)) > 3) return
  const p = cell(wrap(x(s.food) + Math.sign(dx)), wrap(y(s.food) + Math.sign(dy)))
  if (free(s,p)) s.food = p
}

function move(s:Board):Cue | undefined {
  s.heading = s.queue.shift() ?? s.heading
  const [dx,dy] = delta[s.heading], old = s.body[0]!
  const a = x(old) + dx, b = y(old) + dy
  if (s.place !== 'space' && (a < 0 || b < 0 || a >= size || b >= size)) return s.reason = 'wall'
  const head = partner(s.place,cell(wrap(a),wrap(b)))
  if (rocks[s.place].includes(head)) return s.reason = 'rock'
  const gold = head === s.gold?.at, eat = gold || head === s.food
  s.tail = s.body.at(-1)!
  if (s.body.includes(head) && (eat || head !== s.tail)) return s.reason = 'self'
  s.body.unshift(head)
  if (s.magnet) pull(s,head)
  if (!eat) {
    s.body.pop()
    if (head !== s.item?.at) return
    const { kind } = s.item
    s.item = null
    if (kind === 'scissors') {
      s.body.length = Math.max(3, Math.floor(s.body.length / 2))
      s.tail = s.body.at(-1)!
    } else s[kind] = (kind === 'magnet' ? 10 : 5) * second
    return 'item'
  }
  s.score += gold ? 30 : 10
  s.tail = s.body.at(-1)!
  if (gold) s.gold = null
  else {
    s.food = spawn(s)
    if (s.food < 0) return s.reason = 'full'
    if (!s.gold && random(s) < .15) {
      const at = spawn(s)
      if (at >= 0) s.gold = { at, left:5 * second }
    }
  }
  if (!s.item && random(s) < .1) {
    const at = spawn(s)
    if (at >= 0) s.item = { at, left:8 * second, kind:kinds[Math.floor(random(s)*3)]! }
  }
  return gold ? 'gold' : 'food'
}

function steer(s:Board, input:Input) {
  for (const action of input) {
    if (action === 'start' || isPlace(action) || s.queue.length === 2) continue
    const i = directions.indexOf(action)
    if (directions.indexOf(s.queue.at(-1) ?? s.heading) % 2 !== i % 2)
      s.queue.push(s.skull ? directions[(i+2)%4]! : action)
  }
}

export function tick(s:Board, input:Input) {
  steer(s,input)
  // Nothing moves, and no clock runs, until the first direction.
  if (s.waiting && !input.some(isDirection)) return
  s.waiting = false
  for (const key of ['item','gold'] as const) {
    const drop = s[key]
    if (drop && (drop.left -= 50) <= 0) s[key] = null
  }
  s.magnet = Math.max(0,s.magnet - 50)
  s.skull = Math.max(0,s.skull - 50)
  s.elapsed += 50
  const period = interval(s.score)
  if (s.elapsed < period) return
  s.elapsed -= period
  return move(s)
}

export function createSim(seed:number) {
  const machine = createRuntime(flow,{})
  const events:Cue[] = []
  let s = board('meadow',seed)
  function step(input:Input) {
    const playing = machine.getSnapshot().value === 'playing'
    if (!playing) {
      for (const [i,action] of input.entries()) {
        if (isPlace(action) && action !== s.place) {
          s = board(action,seed)
          if (machine.getSnapshot().value === 'over') machine.send({ type:'select' })
        }
        if (action !== 'start') continue
        s = board(s.place,seed)
        const rest = input.slice(i+1)
        steer(s,rest)
        s.waiting = !rest.some(isDirection)
        machine.send({ type:'start' })
        events.push('start')
        return
      }
      return
    }
    const cue = tick(s,input)
    if (cue) events.push(cue)
    if (s.reason) machine.send({ type:'end' })
  }
  return {
    step, events:() => events.splice(0), dispose:() => machine.dispose(),
    state:() => ({ ...s, body:[...s.body], queue:[...s.queue], gold:s.gold && {...s.gold},
      item:s.item && {...s.item}, level:level(s.score), phase:machine.getSnapshot().value }),
  }
}
export type State = ReturnType<ReturnType<typeof createSim>['state']>
