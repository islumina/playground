import { createPool } from 'aipooljs'
import { Graphics, type Application } from 'pixi.js'
import { perspective } from '../../src/core/perspective'
import { still } from '../../src/ui/still'
import { beat, charts } from './chart'
import type { State } from './sim'

const ink = 0x171329, paper = 0xfff5d9
const colours = [0xff775c, 0xffd264, 0x68e6ce, 0xbc9aff]
const line = 491, speed = .32

function stamp(g: Graphics, lane: number, x: number, y: number, colour: number) {
  if (lane === 0) g.circle(x, y, 9)
  if (lane === 1) g.poly([x, y-10, x+11, y+9, x-11, y+9])
  if (lane === 2) g.roundRect(x-8, y-8, 16, 16, 2)
  if (lane === 3) g.poly([x, y-11, x+11, y, x, y+11, x-11, y])
  g.fill(colour)
}

function sleeve(g: Graphics) {
  g.rect(0, 0, 400, 540).fill(0xb69afa)
  for (let i = 0; i < 42; i++) {
    const x = i * 10
    g.moveTo(x, 0).lineTo(x, 540).stroke({ color: ink, width: 1, alpha: .09 })
  }
  for (let i = 0; i < 4; i++) {
    g.rect(i * 100 + 22, 242, 56, 300).fill(colours[i]!)
    stamp(g, i, i * 100 + 50, 491, ink)
  }
  for (let i = 3; i >= 0; i--) {
    g.ellipse(214, 276, 173 + i * 5, 113 + i * 5).fill({ color: ink, alpha: .15 })
  }
  for (const [x,y] of [[55,78],[331,361],[315,70]] as const) {
    g.poly([x,y-29,x+6,y-6,x+26,y,x+6,y+6,x,y+29,x-6,y+6,x-26,y,x-6,y-6]).fill(paper)
  }
}

function record(g: Graphics) {
  g.pivot.set(200, 230)
  g.position.set(200, 216)
  g.scale.y = .69
  g.rotation = -.18
  for (const i of [28, 25, 10, 8]) {
    g.circle(200, 230 + i, 185).fill(i === 28 ? ink : i === 10 ? 0x78659a : 0x413558)
  }
  g.circle(200, 230, 185).fill(ink).stroke({ color: 0x675881, width: 2 })
  g.beginPath().arc(200, 230, 184, 3.45, 4.94).stroke({ color: paper, width: 2 })
  for (let i = 90; i < 180; i += 5) g.beginPath().circle(200, 230, i).stroke({ color: 0x49405e, width: 1 })
  for (const start of [.3, Math.PI + .3]) {
    for (let i = 100; i < 174; i += 8) g.beginPath().arc(200, 230, i, start, start + .54).stroke({ color: paper, width: 3, alpha: .5 })
  }
  g.beginPath().circle(200, 230, 84).fill(0xff775c).circle(200, 230, 58).fill(0xffd264)
  for (let i = 0; i < 6; i++) g.rect(142, 239 + i * 9, 116, i + 2).fill(0xff775c)
  g.circle(200, 230, 11).fill(ink).circle(200, 230, 5).fill(paper)
}

// Leave room in the 32-slot pool for two disjoint frames during a replay jump.
const horizon = 92, ahead = 5.5 * beat
// Matching focal distance to floor height gives unit magnification and slope at the line.
const project = perspective(200, horizon, line - horizon)
const at = (x: number, ms: number) => project(x, line, ms * speed)
type Point = ReturnType<typeof at>

function strip(g: Graphics, a: Point, b: Point, width: number) {
  const w = width * a.k, v = width * b.k
  return g.poly([a.x-w,a.y, a.x+w,a.y, b.x+v,b.y, b.x-v,b.y])
}

function scenery(g: Graphics) {
  g.rect(0, 0, 400, 540).fill(0x40325f)
  g.rect(0, 0, 400, horizon).fill(0xff896a)
  for (let i = 0; i < 8; i++) {
    g.rect(0, i * 10, 400, 10).fill({ color: 0xbc9aff, alpha: 1 - i / 8 })
  }
  g.circle(200, horizon, 73).fill(0xffd264)
  for (let i = 0; i < 6; i++) g.rect(126, 62+i*8, 148, i+1).fill(0xff896a)
  g.rect(0, horizon, 400, 75).fill(0x60467b)
  for (let i = 0; i < 24; i++) {
    const x = i * 17, h = 12 + Math.abs(i - 12) * (3 + i * 7 % 6)
    g.rect(x, 115-h, 17, h).fill(0x342747)
    g.rect(x, 115-h, 5, h).fill(0x795384)
    for (let j = 7; j < h; j += 10) g.rect(x+8, 115-h+j, 6, 3).fill(0xffad78)
  }
  for (let y = 115; y < 540; y += (y-horizon) * .25) {
    g.rect(0, y, 400, 1).fill(0x9674ad)
  }
  const far = { x: 200, y: horizon, k: 0 }
  const bottom = (x: number) => at(x, -150)
  for (const x of [-22, 422]) {
    const edge = bottom(x)
    g.poly([200,horizon, edge.x,edge.y, edge.x,edge.y+120]).fill(ink)
    strip(g, far, edge, 22).fill(x < 0 ? 0xffaf82 : 0xb06986)
    strip(g, far, edge, 12).fill(0x523a67)
  }
  strip(g, far, bottom(200), 200).fill(ink)
  colours.forEach((color, i) => {
    const x = 50 + i * 100
    strip(g, far, bottom(x), 48).fill({ color, alpha: .105 })
    strip(g, far, bottom(x-47), 1).fill({ color, alpha: .36 })
    g.roundRect(x-46, line-23, 92, 50, 25).fill(0x675879)
    g.roundRect(x-46, line-26, 92, 50, 25).fill(0x0c091a)
    g.roundRect(x-42, line-21, 84, 42, 21).stroke({ color, width: 3 })
    stamp(g, i, x, line, color)
  })
}

function pulse(g: Graphics, now: number, state: State) {
  g.clear()
  for (let i = Math.floor(now / beat); i <= now / beat + 18; i++) {
    const ms = i * beat - now
    const p = at(200, ms)
    if (Math.abs(p.y-line) > 27) {
      g.rect(p.x-200*p.k, p.y, 400*p.k, 2*p.k).fill({ color: paper, alpha: i % 4 ? .16 : .38 })
    }
    if (!still) for (const x of [-22, 422]) strip(g, at(x, ms), at(x, ms+180), 8).fill(paper)
  }
  state.lanes.forEach(({ pressed }, i) => {
    if (!pressed) return
    const x = 50 + i * 100, color = colours[i]!
    strip(g, at(x, ahead), at(x, 0), 48).fill({ color, alpha: .22 })
    g.roundRect(x-42, line-21, 84, 42, 21).fill(color).stroke({ color: paper, width: 4 })
    stamp(g, i, x, line, ink)
  })
}

function pill(g: Graphics, lane: number, cap: boolean) {
  const w = cap ? 17 : 39
  const color = cap ? paper : colours[lane]!
  for (let i = 3; i >= 0; i--) {
    g.roundRect(6-w-i, -6-i, 2*w+2*i, 32+2*i, 16+i).fill({ color: 0x080514, alpha: .25 })
  }
  g.roundRect(-w, -9, 2*w, 32, 16).fill(color).stroke({ color: ink, width: 3 })
    .roundRect(-w, -9, 2*w, 32, 16).fill({ color: ink, alpha: .56 })
    .roundRect(-w, -16, 2*w, 32, 16).fill(color)
    .beginPath().arc(16-w, 0, 14, 3.35, 4.71).lineTo(w-16, -14).stroke({ color: paper, width: 2, alpha: .8 })
  if (cap) g.circle(0, 0, 10).fill(ink)
  else stamp(g, lane, 0, 0, ink)
}

export function createView(app: Pick<Application, 'stage' | 'render'>) {
  const cover = app.stage.addChild(new Graphics())
  sleeve(cover)
  const disc = app.stage.addChild(new Graphics())
  record(disc)
  const floor = app.stage.addChild(new Graphics())
  scenery(floor)
  const grid = app.stage.addChild(new Graphics())
  const pool = createPool({
    size: 32,
    create: () => app.stage.addChild(new Graphics({ visible: false })),
    reset(g) { g.visible = false },
  })
  const live = new Map<number, Graphics>()
  const visible = new Set<number>()
  function place(id: number, lane: number, ms: number, opacity: number) {
    visible.add(id)
    let g = live.get(id)
    if (!g) {
      g = pool.acquire()
      pill(g.clear(), lane, id < 0)
      live.set(id, g)
    }
    const p = at(50 + lane * 100, ms)
    g.visible = true
    g.position.set(p.x, p.y)
    g.scale.set(p.k)
    g.alpha = opacity
    g.zIndex = p.y
  }
  function draw(state: State, previous: State, alpha: number) {
    const now = previous.songMs + (state.songMs - previous.songMs) * alpha - state.offset
    disc.visible = cover.visible = state.phase === 'title' || state.phase === 'loading'
    floor.visible = grid.visible = !cover.visible
    visible.clear()
    if (!cover.visible) {
      pulse(grid, now, state)
      const indices = [0, 0, 0, 0]
      charts[state.difficulty].forEach(({ songMs, lane, hold }, id) => {
        const l = state.lanes[lane]!
        const index = indices[lane]!
        indices[lane] = index + 1
        const ms = songMs - now
        if (index < l.index || ms > ahead) return
        const tail = index === l.index && l.tail
        const opacity = Math.min(1, (ahead - ms) / beat)
        if (!tail) place(id, lane, ms, opacity)
        if (hold) {
          const x = 50 + lane * 100, color = colours[lane]!
          const a = at(x, ms+hold), b = at(x, Math.max(0, ms))
          if (ms+hold > 0) {
            strip(grid, a, b, 22).fill({ color, alpha: .6 * opacity })
            strip(grid, a, b, 4).fill({ color, alpha: opacity })
          }
          place(-id-1, lane, ms+hold, opacity)
        }
      })
    }
    for (const [id, g] of live) if (!visible.has(id)) {
      pool.release(g)
      live.delete(id)
    }
    app.stage.sortChildren()
    app.render()
  }
  return { draw, dispose: () => pool.dispose() }
}
