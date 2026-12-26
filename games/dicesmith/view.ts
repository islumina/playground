import { Assets, Container, Graphics, Rectangle, Sprite, Text, Texture, type Application } from 'pixi.js'
import benchUrl from './assets/bench.webp'
import sheetUrl from './assets/sheet.webp'
import { dieAt, floor, plate as thick, project, rowOf, slot, span, trays as shapes, type Shape } from './camera'
import { hands, modes, type Mode } from './rules'
import type { Bench } from './sim'

export interface Rect { x: number, y: number, width: number, height: number }
const swapMs = 360, throwMs = 620
const ease = (u: number) => u * u * (3 - 2 * u)

export async function createView(app: Application) {
  const [bench, sheet] = await Promise.all([Assets.load<Texture>(benchUrl), Assets.load<Texture>(sheetUrl), document.fonts.load('600 40px "Barlow Semi Condensed"')])
  const cut = (x: number, y: number, w: number, h = w) => new Texture({ source: sheet.source, frame: new Rectangle(x, y, w, h) })
  const world = new Container(), ground = new Container(), trays = new Container(), ring = new Graphics(), things = new Container({ sortableChildren: true })
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
    const part = new Sprite({ texture: bench, anchor: .5, x: i * span, y: j * span })
    part.setSize(span)
    if (i) part.scale.x *= -1
    if (j) part.scale.y *= -1
    ground.addChild(part)
  }
  world.addChild(ground, trays, things, ring)
  app.stage.addChild(world)

  const font = { fontFamily: 'Barlow Semi Condensed', fontWeight: '600', fontSize: 90 } as const
  const rows = [0, 1, 2].map(i => {
    const boxes = { wide: cut(0, i * 320, 1280, 320), tall: cut(1280, i * 512, 960, 512) }
    const box = new Sprite({ texture: boxes.wide, anchor: .5 })
    const body = new Sprite({ texture: cut(i * 256, 960, 256), anchor: { x: .5 - .2 / 1.9, y: .5 + .1 / 1.9 } })
    const top = new Text({ text: '', anchor: .5, style: { ...font, fill: i === 2 ? 0x2a1a10 : 0xfff3dd } })
    const die = new Container()
    die.addChild(body, top)
    trays.addChild(box)
    things.addChild(die)
    return { boxes, box, body, top, die }
  })
  const plates = Array.from({ length: 18 }, (_, i) => {
    const body = new Sprite({ texture: cut(i % 3 * 256, 1216, 256), anchor: .5 }), number = new Text({ text: i + 1, anchor: .5, style: { ...font, fill: 0x2a1a10 } })
    const box = new Container()
    box.addChild(body, number)
    things.addChild(box)
    return { box, body, number, from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, moving: false }
  })
  let state: Bench | undefined, picked = -1, focus = -1, dice = 2, shape: Shape = 'wide', scale = 1, area: Rect = { x: 0, y: 0, width: 1, height: 1 }, swapping = 1, throwing = 1, disposed = false

  function measure(to: Shape) {
    const { width, depth } = shapes[to]
    const top = project(0, rowOf(0, dice, to) + depth / 2, .5).y - .1, bottom = project(0, rowOf(dice - 1, dice, to) - depth / 2).y + .16
    const half = project(width / 2, rowOf(dice - 1, dice, to) - depth / 2).x + .1
    return { top, bottom, scale: Math.min(area.width / half / 2, area.height / (bottom - top), 130) }
  }
  function fit() {
    shape = measure('tall').scale > measure('wide').scale ? 'tall' : 'wide'
    const { top, bottom, scale: s } = measure(shape)
    scale = s
    world.scale.set(scale)
    world.position.set(area.x + area.width / 2, area.y + area.height / 2 - (top + bottom) / 2 * scale)
    for (const { box, boxes } of rows) box.texture = boxes[shape]
  }
  function settle() {
    if (!state) return
    hands(state.owners, dice).forEach((hand, die) => hand.forEach((number, place) => { const p = plates[number - 1]!; p.from = p.to = slot(die, place, dice, shape); p.moving = false }))
  }
  function draw() {
    if (disposed) return
    const u = ease(swapping)
    plates.forEach((plate, i) => {
      const x = plate.from.x + (plate.to.x - plate.from.x) * u, y = plate.from.y + (plate.to.y - plate.from.y) * u
      const air = plate.moving ? Math.sin(Math.PI * swapping) * .9 : 0, up = i + 1 === picked ? .34 : 0
      const at = project(x, y, floor + air + up), face = project(x, y, floor + thick + air + up)
      plate.body.position.set(at.x, at.y)
      plate.body.setSize(1.5 * at.k)
      plate.number.position.set(face.x, face.y)
      plate.number.scale.set(.0066 * face.k)
      plate.box.zIndex = plate.moving && swapping < 1 ? 50 + i : up ? 40 : 10 - y
    })
    rows.forEach(({ box, body, top, die }, i) => {
      box.visible = die.visible = i < dice
      const c = project(0, rowOf(i, dice, shape)), { x, y } = dieAt(i, dice, shape)
      box.position.set(c.x, c.y)
      shape === 'wide' ? box.setSize(9 * c.k, 2.25 * c.k) : box.setSize(6 * c.k, 3.2 * c.k)
      const t = Math.min(1, Math.max(0, (throwing * throwMs - i * 70) / (throwMs - 140)))
      const hop = throwing < 1 ? Math.abs(Math.sin(t * Math.PI * 2)) * (1 - t) * 1.1 : 0
      const at = project(x, y, floor + hop), face = project(x, y, floor + .86 + hop)
      body.position.set(at.x, at.y)
      body.setSize(1.9 * at.k)
      body.rotation = throwing < 1 ? Math.sin(t * Math.PI * 4) * .28 * (1 - t) : 0
      top.position.set(face.x, face.y)
      top.scale.set(.0064 * face.k)
      top.visible = throwing === 1
      die.zIndex = 20 - y
    })
    ring.clear()
    const outline = (number: number, color: number) => {
      const { x, y } = plates[number - 1]!.to, e = .43, z = floor + thick + (number === picked ? .34 : 0)
      ring.poly([[-e, -e], [e, -e], [e, e], [-e, e]].map(([a, b]) => project(x + a!, y + b!, z))).stroke({ color, width: .08 })
    }
    for (const number of state?.hint ?? []) outline(number, 0xe08a12)
    if (focus > 0) outline(focus, 0x241a12)
    app.render()
  }
  return {
    layout(screen: Rect, to: Rect) {
      app.renderer.resize(screen.width, screen.height)
      area = to
      fit()
      settle()
      draw()
    },
    show(b: Bench, pick: number, at: number, moved: readonly number[] = []) {
      state = b
      picked = pick
      focus = at
      const n = modes[b.mode as Mode].dice
      if (n !== dice) { dice = n; fit() }
      plates.forEach(({ box }, i) => { box.visible = i < b.owners.length })
      hands(b.owners, dice).forEach((hand, die) => hand.forEach((number, place) => {
        const plate = plates[number - 1]!, to = slot(die, place, dice, shape)
        // Neighbours slide over to keep each row in order, and the swapped pair flies.
        plate.from = moved.length ? { ...plate.to } : to
        plate.to = to
        plate.moving = moved.includes(number)
      }))
      swapping = moved.length ? 0 : 1
      rows.forEach(({ top }, i) => { top.text = b.thrown[i] ?? '' })
      draw()
    },
    throw() { throwing = 0 },
    get columns() { return shapes[shape].columns },
    advance(ms: number) {
      swapping = Math.min(1, swapping + ms / swapMs)
      throwing = Math.min(1, throwing + ms / throwMs)
      return swapping === 1 && throwing === 1
    },
    finish() { swapping = throwing = 1 },
    /** The number under a point of the screen, or -1. */
    hit(x: number, y: number) {
      const px = (x - world.x) / scale, py = (y - world.y) / scale
      let best = -1, least = .72 ** 2
      plates.forEach(({ box, to }, i) => {
        const at = project(to.x, to.y, floor + thick), d = (px - at.x) ** 2 + (py - at.y) ** 2
        if (box.visible && d < least) { least = d; best = i + 1 }
      })
      return best
    },
    draw,
    dispose() { disposed = true },
  }
}
