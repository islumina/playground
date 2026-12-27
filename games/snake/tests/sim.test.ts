import { expect, test, vi } from 'vitest'
import { Graphics } from 'pixi.js'
import { snake } from '../view'
import { swipe } from '../controls'
import { createRunner } from '../../../src/core/runner'
import { createRng } from '../../../src/core/rng'
import { record, replay } from '../../../src/core/replay'
import { cells, partner, places, rocks, type Place } from '../places'
import { board, createSim, directions, interval, level, second, tick, valid, type Input } from '../sim'

function setup(place:Place = 'meadow') {
  const s = board(place,42)
  s.food = 0
  return s
}
type Board = ReturnType<typeof setup>
function move(s:Board,input:Input = []) {
  s.elapsed = interval(s.score)-50
  return tick(s,input)
}

test('seeded phases, immutable snapshots, valid batches and replay hash',() => {
  const sim = createSim(123)
  expect(sim.state()).toMatchObject({ phase:'title',place:'meadow',body:[210,230,250],heading:'up' })
  sim.state().body.pop()
  expect(sim.state().body).toHaveLength(3)
  const frames:Input[] = [['city'],['start'],['space','start'], ['up'], ...Array<Input>(99).fill([])]
  const tape = record(sim,frames)
  expect(sim.state()).toMatchObject({ phase:'over',place:'city',reason:'wall' })
  expect(tape.events).toEqual(['start','wall'])
  expect(replay(createSim(123),JSON.parse(JSON.stringify(tape)))).toEqual(tape)
  expect(replay(createSim(124),tape).hash).not.toBe(tape.hash)
  sim.step(['space','start'])
  expect(sim.state()).toMatchObject({ phase:'playing',place:'space',score:0,elapsed:0 })
  for (const frame of frames) expect(valid(frame)).toBe(true)
  for (const frame of [null,'up',1,{},['down',0],['constructor'],['pause'],[[]]]) expect(valid(frame)).toBe(false)
  sim.dispose()
})

test('move deadlines at every speed carry fractional ticks, including the cap',() => {
  for (let i=0;i<=12;i++) {
    const s = setup('space')
    s.score = i*50
    expect(level(s.score+49)).toBe(i+1)
    const period = Math.max(50,150-i*10)*3
    let moves = 0
    s.body = [20,21,22]
    s.heading = 'left'
    for (let n=1;n<=180;n++) {
      const head = s.body[0]
      tick(s,[])
      if (s.body[0] !== head) moves++
      expect(moves).toBe(Math.floor(n*50/period))
      expect(s.elapsed).toBe(n*50%period)
    }
  }
})

test('queue holds two legal corners relative to the last accepted turn',() => {
  const s = setup()
  tick(s,['up','down','right','left','right','down','left'])
  expect(s.queue).toEqual(['right','down'])
  move(s)
  expect(s.body[0]).toBe(211)
  move(s)
  expect(s.body[0]).toBe(231)
})

test('city blocks, walls, four wraps and both portal directions',() => {
  expect(rocks.meadow).toEqual([])
  expect(rocks.city).toHaveLength(20)
  expect(rocks.space).toHaveLength(8)
  const city = setup('city')
  city.body = [144,164,184]
  expect(move(city)).toBe('rock')
  for (const [from,to,dir] of [[20,39,'left'],[39,20,'right'],[1,381,'up'],[381,1,'down']] as const) {
    for (const place of places) {
      const s = setup(place)
      s.body[0] = from
      s.heading = dir
      move(s)
      if (place === 'space') expect(s.body[0]).toBe(to)
      else expect(s.reason).toBe('wall')
    }
  }
  for (const [from,to] of [[62,357],[377,42],[77,342],[362,57]] as const) {
    const s = setup('space')
    s.body[0] = from
    move(s)
    expect(s.body[0]).toBe(to)
    expect(s.heading).toBe('up')
    move(s)
    expect(s.body[0]).toBe(to-20)
  }
})

test('only a departing tail is safe, including after teleport',() => {
  const s = setup()
  s.body = [210,211,191,190]
  move(s)
  expect(s.body).toEqual([190,210,211,191])
  s.body = [210,211,191,190,189]
  expect(move(s)).toBe('self')
  const portal = setup('space')
  portal.body = [62,63,357,358]
  expect(move(portal)).toBe('self')
  const eating = setup()
  eating.body = [210,211,191,190]
  eating.food = 190
  expect(move(eating)).toBe('self')
})

test('ordinary and gold both grow, score and level up, only ordinary respawns',() => {
  const s = setup()
  s.score = 10
  s.food = 190
  s.gold = { at:170,left:500 }
  expect(move(s)).toBe('food')
  expect(s.score).toBe(20)
  expect(s.body).toEqual([190,210,230,250])
  const food = s.food
  expect(move(s)).toBe('gold')
  expect(s.body).toHaveLength(5)
  expect(s.food).toBe(food)
  expect(s.gold).toBeNull()
  expect(s.score).toBe(50)
  expect(interval(s.score)).toBe(420)
})

test('spawn rolls, uniform free-cell index, lifetimes and equal item kinds',() => {
  const counts = { scissors:0,magnet:0,skull:0 }
  for (let seed=0;seed<2000;seed++) {
    const s = board('space',seed)
    const rng = createRng(seed)
    const free = cells.filter(p => !rocks.space.includes(p) && partner('space',p) === p && !s.body.includes(p))
    expect(s.food).toBe(free[Math.floor(rng.next()*free.length)])
    s.food = 190
    move(s)
    rng.next()
    if (rng.next() < .15) {
      expect(s.gold?.left).toBe(5*second)
      rng.next()
    } else expect(s.gold).toBeNull()
    if (rng.next() < .1) {
      rng.next()
      const kind = (['scissors','magnet','skull'] as const)[Math.floor(rng.next()*3)]!
      expect(s.item).toMatchObject({ kind,left:8*second })
      counts[kind]++
    } else expect(s.item).toBeNull()
    const gold = board('meadow',seed)
    gold.food = 0
    gold.gold = { at:190,left:500 }
    const draw = createRng(gold.rng).next()
    move(gold)
    expect(!!gold.item).toBe(draw < .1)
    expect(gold.gold).toBeNull()
  }
  expect(Math.min(...Object.values(counts))).toBeGreaterThan(30)
})

test('uncollected drops keep their cells and clocks after another meal',() => {
  for (let seed=0;seed<100;seed++) {
    const s = board('meadow',seed)
    s.food = 190
    s.gold = { at:5,left:500 }
    s.item = { at:6,left:2000,kind:'skull' }
    move(s)
    expect(s.gold).toEqual({ at:5,left:450 })
    expect(s.item).toEqual({ at:6,left:1950,kind:'skull' })
    expect([5,6]).not.toContain(s.food)
  }
})

test('magnet moves ordinary fruit diagonally, respects radius, occupancy and wrapped distance',() => {
  for (const [food,to] of [[127,148],[126,126],[169,169],[130,150],[231,231]] as const) {
    const s = setup()
    s.food = food
    s.magnet = second
    move(s)
    expect(s.food).toBe(to)
  }
  for (const block of ['gold','item'] as const) {
    const s = setup()
    s.magnet = second
    s.food = 127
    s[block] = { at:148,left:second,kind:'magnet' }
    move(s)
    expect(s.food).toBe(127)
    expect(s[block]?.at).toBe(148)
  }
  for (const [head,food,to] of [[20,38,39],[43,41,41],[204,206,206],[1,361,381]] as const) {
    const s = setup('space')
    s.body = [head+20,head+40,head+60]
    s.food = food
    s.magnet = second
    move(s)
    expect(s.food).toBe(to)
  }
})

test('scissors cut after the tail leaves, rounded down with a minimum of three',() => {
  for (const length of [3,4,5,7,8,9]) {
    const s = setup()
    s.body = Array.from({ length },(_,i) => 210+i)
    s.item = { at:190,kind:'scissors',left:400 }
    expect(move(s)).toBe('item')
    expect(s.body).toHaveLength(Math.max(3,Math.floor(length/2)))
    expect(s.item).toBeNull()
  }
})

test('overlapping effects refresh independently and skull reverses on press',() => {
  const s = setup()
  for (const kind of ['magnet','skull','magnet','skull'] as const) {
    s.item = { at:s.body[0]!-20,kind,left:500 }
    move(s)
    expect(s[kind]).toBe((kind === 'magnet' ? 10 : 5)*second)
  }
  expect(s.magnet).toBe(10*second-50)
  s.skull = 50
  tick(s,['right'])
  expect(s.skull).toBe(0)
  expect(s.queue).toEqual(['left'])
  move(s,['down'])
  expect(s.heading).toBe('left')
  expect(s.queue).toEqual(['down'])
})

test('all four countdowns expire on their exact tick',() => {
  const s = setup('space')
  s.heading = 'right'
  s.body = [23,22,21]
  s.food = 200
  s.gold = { at:201,left:5*second }
  s.item = { at:202,kind:'magnet',left:8*second }
  s.magnet = 10*second
  s.skull = 5*second
  for (let n=1;n<=600;n++) {
    tick(s,[])
    expect(s.skull).toBe(Math.max(0,15000-50*n))
    expect(s.magnet).toBe(30000-50*n)
    expect(s.gold?.left ?? 0).toBe(Math.max(0,15000-50*n))
    expect(s.item?.left ?? 0).toBe(Math.max(0,24000-50*n))
  }
})

test('full board wins, last ordinary fruit takes priority over optional drops',() => {
  for (let seed=0;seed<32;seed++) {
    const s = board('meadow',seed)
    s.body = [210,...cells.filter(p => ![190,210,170].includes(p))]
    s.food = 190
    expect(move(s)).toBe('food')
    expect(s.food).toBe(170)
    expect(s.gold ?? s.item).toBeNull()
    expect(move(s)).toBe('full')
    expect(s.body).toHaveLength(400)
    expect(s.food).toBe(-1)
  }
})

test('3000 random games preserve occupancy through every move',() => {
  const rng = createRng(2026)
  for (let seed=0;seed<3000;seed++) {
    const place = places[seed%3]!, sim = createSim(seed)
    sim.step([place,'start'])
    let s = sim.state()
    while (s.phase === 'playing') {
      const input = rng.next() < .35 ? [directions[Math.floor(rng.next()*4)]!] : []
      const ticks = Math.ceil((interval(s.score)-s.elapsed)/50)
      sim.step(input)
      for (let i=1;i<ticks;i++) sim.step([])
      s = sim.state()
      const occupied = new Set(s.body)
      if (occupied.size !== s.body.length || s.body.length < 3 || s.body.some(p => p<0 || p>=400 || rocks[place].includes(p)))
        throw Error('Invalid body at seed '+seed)
      for (const p of [s.food,s.gold?.at,s.item?.at]) {
        if (p === undefined || p === -1 && s.reason === 'full') continue
        if (p<0 || p>=400 || occupied.has(p) || rocks[place].includes(p) || partner(place,p) !== p)
          throw Error('Invalid drop at seed '+seed)
        occupied.add(p)
      }
    }
    expect(s.phase).toBe('over')
    sim.dispose()
  }
})

test('stopping the live runner freezes all clocks and the fractional move',() => {
  vi.useFakeTimers()
  const s = setup()
  s.gold = { at:1,left:5*second }
  s.item = { at:2,kind:'magnet',left:8*second }
  s.magnet = 10*second
  s.skull = 5*second
  const runner = createRunner({
    step:(input:Input) => tick(s,input), state:() => s, events:() => [], dispose() {},
  },{ input:() => [], events() {}, render() {} })
  try {
    runner.start()
    vi.advanceTimersByTime(100)
    runner.stop()
    const before = structuredClone(s)
    expect(before.elapsed).toBeGreaterThan(0)
    vi.advanceTimersByTime(11000)
    expect(s).toEqual(before)
    runner.start()
    vi.advanceTimersByTime(80)
    expect(s.body[0]).toBe(190)
    expect(s.magnet).toBeGreaterThan(29000)
  } finally {
    runner.dispose()
    vi.useRealTimers()
  }
})

test('swipe follows one pointer, re-anchors at 24 CSS pixels and cancels',() => {
  const turns:string[] = []
  const stroke = swipe(dir => turns.push(dir))
  const p = { pointerId:1,clientX:50,clientY:50,button:0,isPrimary:true }
  stroke.down(p)
  stroke.down({ ...p,pointerId:2 })
  stroke.move({ ...p,pointerId:2,clientX:100 })
  stroke.end({ pointerId:2 })
  stroke.move({ ...p,clientX:73 })
  expect(turns).toEqual([])
  stroke.move({ ...p,clientX:74 })
  stroke.move({ ...p,clientX:74,clientY:26 })
  stroke.end(p)
  stroke.move({ ...p,clientY:100 })
  expect(turns).toEqual(['right','up'])
})

test('Pixi draws continuous corners and splits the stroke on wraps and portals',() => {
  const g = new Graphics()
  const s = setup('space')
  s.body = [211,210,230]
  s.heading = 'right'
  s.tail = 250
  snake(g,s,.5)
  expect(g.containsPoint({ x:352,y:336 })).toBe(true)
  expect(g.containsPoint({ x:336,y:352 })).toBe(true)
  expect(g.containsPoint({ x:368,y:336 })).toBe(false)
  for (const t of [0,.25,.5,.75,1]) {
    s.body = [20,39,38]
    s.tail = 37
    snake(g.clear(),s,t)
    expect(g.containsPoint({ x:320,y:48 })).toBe(false)
    s.body = [357,62,82]
    s.tail = 102
    snake(g.clear(),s,t)
    expect(g.containsPoint({ x:320,y:336 })).toBe(false)
    s.body = [337,357,62]
    s.tail = 82
    snake(g.clear(),s,t)
    expect(g.containsPoint({ x:320,y:336 })).toBe(false)
  }
  g.destroy()
})

test('waits for the first direction with every clock stopped', () => {
  const sim = createSim(42)
  sim.step(['space','start'])
  const before = sim.state()
  for (let i = 0; i < 600; i++) sim.step([])
  expect(sim.state()).toEqual(before)
  sim.step(['down'])
  expect(sim.state()).toMatchObject({ waiting:false, heading:'up', queue:[], elapsed:50 })
  sim.dispose()
})
