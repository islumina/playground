import { createPool } from 'aipooljs'
import { createPixiSpriteAnimator } from 'aispritejs/pixi'
import { Assets, Container, Graphics, Rectangle, Sprite, Text, Texture, type Application } from 'pixi.js'
import { createRng } from '../../src/core/rng'
import fieldUrl from './assets/field.webp'
import sheetUrl from './assets/sheet.webp'
import { project, sites, span } from './camera'
import { crystal, digs, survey, tests } from './rules'
import type { Haul, Season } from './season'

export const dayMs = 1500
export interface Rect { x: number, y: number, width: number, height: number }

const cut = (sheet: Texture, x: number, y: number, size: number) => new Texture({ source: sheet.source, frame: new Rectangle(x, y, size, size) })
/** Where each traced sprite sits: width in world units, and the ground point under its centre. */
const place = { rig: { span: 5, x: .95, y: .35 }, flag: { span: 1.95, x: .3, y: .25 } }
const anchor = ({ span, x, y }: typeof place.rig) => ({ x: .5 - x / span, y: .5 + y / span })

interface Throw { kind: 'ore' | 'crystal', at: number, life: number, from: { x: number, y: number }, dx: number, dy: number, spin: number, size: number, sprite?: Sprite }

export async function createView(app: Application) {
  const [field, sheet] = await Promise.all([Assets.load<Texture>(fieldUrl), Assets.load<Texture>(sheetUrl), document.fonts.load('600 20px "Barlow Semi Condensed"')])
  const rig = Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['rig-' + i, cut(sheet, i % 6 * 360, Math.floor(i / 6) * 360, 360)]))
  const lumps = {
    ore: Array.from({ length: 8 }, (_, i) => cut(sheet, 200 + i * 80, 720, 80)),
    crystal: Array.from({ length: 8 }, (_, i) => cut(sheet, 200 + i * 80, 800, 80)),
  }
  const flag = cut(sheet, 0, 720, 200)

  const world = new Container(), labels = new Container()
  // Mirrored copies carry the ground past the edge of the picture on very wide windows.
  const ground = new Container()
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
    const part = new Sprite({ texture: field, anchor: .5, x: i * span, y: j * span })
    part.setSize(span)
    if (i) part.scale.x *= -1
    if (j) part.scale.y *= -1
    ground.addChild(part)
  }
  const ring = new Graphics(), stock = new Container(), things = new Container(), air = new Container()
  world.addChild(ground, ring, stock, things, air)
  app.stage.addChild(world, labels)

  const style = { fontFamily: 'Barlow Semi Condensed', fontWeight: '600', fontSize: 19, fill: 0xfff6e6, stroke: { color: 0x2a160b, width: 4, join: 'round' } } as const
  const spots = sites.map(({ x, y }) => {
    const at = project(x, y)
    const marker = new Sprite({ texture: flag, anchor: anchor(place.flag), x: at.x, y: at.y })
    marker.setSize(place.flag.span * at.k)
    const body = new Sprite({ texture: rig['rig-0']!, anchor: anchor(place.rig), x: at.x, y: at.y, visible: false })
    const animator = createPixiSpriteAnimator(body, {
      inputs: { digging: { type: 'boolean', default: false } },
      initial: 'idle',
      states: { idle: { animation: 'idle', loop: true }, dig: { animation: 'dig', loop: true } },
      transitions: [
        { from: 'idle', to: 'dig', when: [{ input: 'digging', op: 'Equals', value: true }] },
        { from: 'dig', to: 'idle', when: [{ input: 'digging', op: 'Equals', value: false }] },
      ],
      animations: { idle: ['rig-0'], dig: Object.keys(rig) },
      defaultFrameDuration: 42,
    }, rig)
    body.setSize(place.rig.span * at.k)
    things.addChild(marker, body)
    const label = new Text({ text: '', style, anchor: .5, visible: false })
    const found = new Text({ text: '', style: { ...style, fontSize: 23, fill: 0x9fe8f6, stroke: { color: 0x07242e, width: 4, join: 'round' } }, anchor: .5, visible: false })
    labels.addChild(label, found)
    return { at, marker, body, animator, label, found }
  })

  const pool = createPool({
    size: 128, onOverflow: 'grow',
    create: () => air.addChild(new Sprite({ anchor: .5, visible: false })),
    reset: sprite => { sprite.visible = false },
  })
  let throws: Throw[] = [], time = dayMs, scale = 1, chosen = -1, season: Season | undefined, crystals: Haul[] = [], disposed = false
  const free = (t: Throw) => { if (t.sprite) pool.release(t.sprite); delete t.sprite }

  function fly() {
    for (const t of throws) {
      const u = (time - t.at) / t.life
      if (u < 0 || u >= 1) { free(t); continue }
      const sprite = t.sprite ??= pool.acquire()
      sprite.texture = lumps[t.kind][Math.floor(u * t.spin * 8) % 8]!
      sprite.setSize(t.size)
      sprite.position.set(t.from.x + t.dx * u, t.from.y + t.dy * u - 4 * u * (1 - u) * (t.kind === 'ore' ? .75 : 1.5))
      sprite.visible = true
    }
  }
  function draw() {
    if (disposed) return
    fly()
    const u = Math.min(1, time / dayMs)
    for (const { plot } of crystals) {
      const { found, at } = spots[plot]!
      found.visible = u > .3
      found.position.set(world.x + at.x * scale, world.y + (at.y - 1.5 - .35 * Math.min(1, (u - .3) * 2)) * scale)
    }
    app.render()
  }
  function heap(s: Season) {
    for (const child of stock.removeChildren()) child.destroy()
    if (!s.ore) return
    // One lump for about every 25 units, shared out between the rigs, up to a full ring of 14.
    const each = Math.min(14, Math.ceil(s.ore / 25 / s.rigs.length))
    for (const plot of s.rigs) {
      const rng = createRng(plot * 977 + 5), { x, y } = sites[plot]!
      const pile = Array.from({ length: each }, (_, i) => ({ x: x - .95 + rng.next() * .5 + (i % 4) * .1, y: y - .62 - rng.next() * .42, turn: Math.floor(rng.next() * 8) }))
      for (const lump of pile.sort((a, b) => b.y - a.y)) {
        const at = project(lump.x, lump.y, .06)
        const sprite = new Sprite({ texture: lumps.ore[lump.turn]!, anchor: .5, x: at.x, y: at.y })
        sprite.setSize(.36 * at.k)
        const shadow = new Graphics().ellipse(at.x + .07, at.y + .06, .13, .07).fill({ color: 0x1c0d06, alpha: .4 })
        stock.addChild(shadow, sprite)
      }
    }
  }
  return {
    layout(screen: Rect, area: Rect) {
      app.renderer.resize(screen.width, screen.height)
      const corners = sites.map(({ x, y }) => project(x, y))
      const left = Math.min(...corners.map(p => p.x)) - 1.2, right = Math.max(...corners.map(p => p.x)) + 1.2
      const top = Math.min(...corners.map(p => p.y)) - 2, bottom = Math.max(...corners.map(p => p.y)) + 1.4
      scale = Math.min(area.width / (right - left), area.height / (bottom - top))
      world.scale.set(scale)
      world.position.set(area.x + area.width / 2 - (left + right) / 2 * scale, area.y + area.height / 2 - (top + bottom) / 2 * scale)
      for (const { at, label } of spots) label.position.set(world.x + at.x * scale, world.y + (at.y + .98) * scale)
      draw()
    },
    show(s: Season, plot: number) {
      season = s
      const rates = survey(s.seed), tested = tests(s.seed)
      spots.forEach(({ marker, body, label, found }, i) => {
        const built = s.rigs.includes(i)
        marker.visible = !built
        body.visible = built
        label.visible = built || tested.includes(i)
        if (label.visible) label.text = digs(rates[i]!, s.level)
        found.visible = false
      })
      crystals = time < dayMs ? s.haul.filter(h => h.crystals) : []
      heap(time < dayMs ? { ...s, ore: Math.max(0, s.ore - s.haul.reduce((sum, h) => sum + h.ore, 0)) } : s)
      chosen = plot
      ring.clear()
      if (plot >= 0) {
        const { x, y } = sites[plot]!
        ring.poly(Array.from({ length: 48 }, (_, i) => project(x + Math.cos(i / 24 * Math.PI) * 1.08, y + Math.sin(i / 24 * Math.PI) * 1.08))).stroke({ color: 0xfff6e6, width: .075 })
      }
      draw()
    },
    start(s: Season) {
      // Nothing moves while the drill head is broken, so that day is short.
      time = s.haul.length ? 0 : dayMs - 400
      throws.forEach(free)
      throws = s.haul.flatMap(({ plot, ore, crystals }) => {
        const rng = createRng((s.seed ^ s.day * 7919 ^ plot * 104729) >>> 0), { x, y } = sites[plot]!
        const from = project(x + .26, y - .1, .3), to = project(x - .75, y - .85)
        const make = (kind: Throw['kind'], at: number, life: number, size: number): Throw => ({
          kind, at, life, from, size, spin: 1 + rng.next() * 2, dx: to.x - from.x + (rng.next() - .5) * .8, dy: to.y - from.y + (rng.next() - .5) * .35,
        })
        return [
          ...Array.from({ length: Math.round(ore / 5) }, () => make('ore', 60 + rng.next() * (dayMs - 500), 320 + rng.next() * 120, .22 + rng.next() * .14)),
          ...Array.from({ length: crystals }, () => make('crystal', 260 + rng.next() * 300, 720, .5)),
        ]
      })
      for (const { plot, crystals } of s.haul) if (crystals) spots[plot]!.found.text = '+' + crystals * crystal
      for (const { plot } of s.haul) spots[plot]!.animator.setInput('digging', true)
    },
    /** Runs the working day. True when it is over. */
    advance(ms: number) {
      time = Math.min(dayMs, time + ms)
      // Rigs start one after the other, so they do not nod in step.
      season?.rigs.forEach((plot, i) => { if (time > i * 23) spots[plot]!.animator.update(ms) })
      return time === dayMs
    },
    finish() {
      time = dayMs
      throws.forEach(free)
      throws = []
      for (const { animator } of spots) { animator.setInput('digging', false); animator.update(0) }
    },
    /** The plot under a point of the screen, or -1. */
    hit(x: number, y: number) {
      const px = (x - world.x) / scale, py = (y - world.y) / scale
      let best = -1, near = 1.25 ** 2
      spots.forEach(({ at }, i) => {
        const d = (px - at.x) ** 2 + ((py - at.y + .25) * 1.1) ** 2
        if (d < near) { near = d; best = i }
      })
      return best
    },
    get chosen() { return chosen },
    draw,
    dispose() {
      disposed = true
      for (const { animator } of spots) animator.dispose()
      pool.dispose()
    },
  }
}
