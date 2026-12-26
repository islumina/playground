import { Container, Graphics, type Application } from 'pixi.js'
import { still } from '../../src/ui/still'
import { levels, type Level } from './levels'
import type { Direction, State } from './sim'

const ink = 0x10192a
const mint = 0x63f2cd
const cream = 0xfff9e5

function project(p: number, width: number) {
  return { x: (p % width) * 80 + 40, y: Math.floor(p / width) * 60 + 110 }
}

function shadow(g: Graphics, x: number, y: number, w: number, h: number) {
  for (const pad of [7, 4, 1, -2]) {
    g.roundRect(x-w-pad, y-h-pad, 2*(w+pad), 2*(h+pad), 8)
      .fill({ color: 0x040b1b, alpha: .23 })
  }
}

function warehouse(g: Graphics, { tiles, width }: Level) {
  g.clear().roundRect(0, 76, 640, 448, 12).fill(0x233149).rect(0, 80, 640, 420).fill(ink)
  for (const x of [20, 540]) {
    for (let i = x; i < x+76; i += 16) {
      g.poly([i,516, i+6,506, i+15,506, i+9,516]).fill(0xc78a3e)
    }
  }
  for (const [i, c] of [...tiles].entries()) {
    if (c === '#') continue
    const { x, y } = project(i, width)
    g.roundRect(x-39,y-29,78,58,4).fill(0x24354e)
    if (c !== '.') g.circle(x,y,2.5).fill(0x405372)
    else {
      for (const r of [38, 33, 28]) g.ellipse(x,y,r,r*.75).fill({ color: mint, alpha: .12 })
      g.ellipse(x,y,26,19).stroke({ width:4, color:mint }).ellipse(x,y,9,7).fill(mint)
      for (const d of [-36,36]) g.roundRect(x+d-2,y-9,4,18,2).fill(mint)
    }
  }
  for (const [i, c] of [...tiles].entries()) {
    if (c !== '#') continue
    const { x, y } = project(i, width)
    // Leave the full playable footprint behind a cutaway wall visible.
    const h = i < width || tiles[i-width] === '#' ? 32 : 6
    const top = y-29-h
    shadow(g, x+h*.25, y+h*.25, 39, 29)
    g.roundRect(x-39,top,78,58+h,6).fill(0x19263d)
      .roundRect(x-38,top,76,55+h,5).fill(0x2b3c58)
      .roundRect(x-39,top,78,58,6).fill(0x7189a7)
      .roundRect(x-37,top+3,76,55,5).fill(0x405372)
      .roundRect(x-37,top+3,72,51,4).fill(0x495f80)
    for (const d of [-28,28]) {
      g.circle(x+d,top+11,3).fill(0x7189a7).circle(x+d,top+10,3).fill(0x263750)
    }
    if (h > 6 && tiles[i+width] !== '#') {
      for (const d of [-6,0,6]) g.roundRect(x-16,y+11+d,32,3,1).fill(0x18263c)
    }
  }
}

function crate(g: Graphics, done: boolean) {
  const dark = done ? 0x126558 : 0x8d421f
  const mid = done ? 0x25ad91 : 0xdd7b28
  const light = done ? mint : 0xffbf46
  const edge = done ? 0xbdffe9 : 0xffe095
  g.clear().roundRect(-33,-49,66,72,5).fill(dark).stroke({ color:ink, width:3 })
    .roundRect(-31,-20,62,40,3).fill(mid)
  for (const y of [0,10]) g.rect(-31,y,62,2).fill(dark)
  g.roundRect(-33,-50,66,42,5).fill(edge).roundRect(-31,-47,62,38,3).fill(light)
  for (const y of [-36,-23]) g.rect(-30,y,60,2).fill({ color:dark, alpha:.34 })
  for (const x of [-25,18]) {
    g.rect(x,-49,7,70).fill(dark).rect(x,-49,7,41).fill(mid)
      .rect(x,-49,2,41).fill(edge).circle(x+3.5,14,2).fill(edge)
  }
  if (done) {
    g.moveTo(-12,-29).lineTo(-4,-21).lineTo(12,-37)
      .stroke({ color:dark, width:7, cap:'round', join:'round' })
  } else {
    for (const d of [-13,13]) g.moveTo(d,-41).lineTo(-d,-16).stroke({ color:dark, width:5 })
  }
}

function worker(g: Graphics, facing: Direction, push: boolean, stride: number) {
  const side = facing === 'left' || facing === 'right'
  const back = facing === 'up'
  const red = 0xb94348
  const coral = 0xff7361
  const lean = push && side ? 7 : 0
  g.clear()
  g.scale.x = facing === 'left' ? -1 : 1
  for (const d of [-1,1]) {
    const x = d*(9+stride*5)
    g.roundRect(x-7,4,14,16,5).fill(0x385277)
      .roundRect(x-8,12+d*stride*3,17,10,4).fill(ink)
  }
  g.roundRect(lean/2-16,-16,32,30,9).fill(red).stroke({ color:ink, width:3 })
    .roundRect(lean/2-14,-12,28,21,6).fill(coral)
    .rect(lean/2-14,1,28,5).fill(cream)
  function arms() {
    for (const d of [-1,1]) {
      const x = side && push ? 42 : d*20
      const y = push ? (side ? -6+d*7 : back ? -40 : 25) : 5+d*stride*5
      g.moveTo(side && push ? 6 : d*13,-9).lineTo(x,y).stroke({ color:red, width:12, cap:'round' })
        .circle(x,y,8).fill(ink).circle(x,y-1,6).fill(0xffbf46)
    }
  }
  if (back) arms()
  g.roundRect(lean-22,-45,44,37,15).fill(red).stroke({ color:ink, width:3 })
  if (!back) {
    const x = lean + (side ? 10 : 0)
    g.roundRect(x-(side ? 12 : 18),-36,side ? 25 : 36,24,11).fill(ink)
    for (const d of [-1,1]) g.ellipse(x+d*(side ? 5 : 7),-23,3,4).fill(cream)
  } else g.roundRect(-11,-22,22,6,3).fill(ink)
  g.roundRect(lean-23,-54,46,23,12).fill(coral).stroke({ color:ink, width:3 })
    .roundRect(lean-5,-54,10,21,4).fill(0xffac83)
    .roundRect(lean-24+(side ? 6 : 0),-36,48,7,3).fill(red)
    .roundRect(lean-24+(side ? 6 : 0),-37,48,4,2).fill(0xff9878)
  if (!back) arms()
}

export function createView(app: Pick<Application, 'stage' | 'render'>, manual: boolean) {
  const ground = app.stage.addChild(new Graphics())
  const shadows = app.stage.addChild(new Graphics())
  const actors = app.stage.addChild(new Container())
  const player = actors.addChild(new Graphics({ label: 'worker' }))
  let boxes: Graphics[] = []
  let room = -1
  function draw(state: State, from = state, t = 1) {
    const level = levels[state.level]!
    if (room !== state.level) {
      room = state.level
      warehouse(ground, level)
      for (const box of boxes) box.destroy()
      boxes = state.crates.map(() => actors.addChild(new Graphics({ label: 'crate' })))
    }
    function place(g: Graphics, old: number, pos: number) {
      const a = project(old, level.width), b = project(pos, level.width)
      g.position.set(a.x+t*(b.x-a.x), a.y+t*(b.y-a.y))
      g.zIndex = g.y
    }
    shadows.clear()
    state.crates.forEach((p, i) => {
      const old = from.crates[i]!
      const box = boxes[i]!
      place(box, old, p)
      shadow(shadows, box.x+6, box.y+6, 32, 20)
      crate(box, level.goals.includes(t === 1 ? p : old))
    })
    place(player, from.player, state.player)
    shadow(shadows, player.x+8, player.y+14, 23, 10)
    worker(player, state.facing, t < 1 && state.pushes > from.pushes, 4*t*(1-t))
    actors.sortChildren()
    app.render()
  }

  const queue: State[] = []
  let current: State
  let frame = 0
  let start = 0
  function animate(now: number) {
    const target = queue[0]!
    const moving = current.level === target.level && Math.abs(current.moves - target.moves) === 1
    const t = moving ? Math.max(0, Math.min(1, (now - start) / 120)) : 1
    draw(target, moving ? current : target, t * (2 - t))
    if (t === 1) {
      current = target
      queue.shift()
      start = now
    }
    frame = queue.length ? requestAnimationFrame(animate) : 0
  }
  return {
    show(state: State) {
      if (manual || still || !current || (!frame && (current.phase === 'title' || current.level !== state.level))) {
        current = state
        draw(state)
        return
      }
      queue.push(state)
      if (!frame) {
        start = performance.now()
        frame = requestAnimationFrame(animate)
      }
    },
    dispose() { cancelAnimationFrame(frame); queue.length = 0 },
  }
}
