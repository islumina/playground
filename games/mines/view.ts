import { Assets, Container, Graphics, Rectangle, Sprite, Text, Texture, type Application } from 'pixi.js'
import sheetUrl from './assets/sheet.webp'
import tallUrl from './assets/tall.webp'
import wideUrl from './assets/wide.webp'
import { fit, project, site, span } from './camera'
import { count, size, width } from './rules'
import type { Board } from './sim'

export interface Rect { x: number, y: number, width: number, height: number }
const cellSpan = 1.6
const ink = [0, 0x1d4f91, 0x2c6a35, 0xb03022, 0x4b2a78, 0x83481a, 0x17696c, 0x2b2420, 0x6b6560]
const liftMs = 260

export async function createView(app: Application) {
  const [tall, wide, sheet] = await Promise.all([
    ...[tallUrl, wideUrl, sheetUrl].map(url => Assets.load<Texture>(url)), document.fonts.load('600 40px "Barlow Semi Condensed"'),
  ]) as [Texture, Texture, Texture, unknown]
  const cut = (x: number, y: number) => new Texture({ source: sheet.source, frame: new Rectangle(x * 256, y * 256, 256, 256) })
  const glaze = Array.from({ length: 6 }, (_, i) => cut(i, 0)), mineTexture = cut(0, 1), flagTexture = cut(1, 1)

  const world = new Container(), ground = new Container(), marks = new Graphics(), numbers = new Container(), things = new Container(), glow = new Graphics()
  const beds: Sprite[] = []
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
    const bed = new Sprite({ texture: tall, anchor: .5, x: i * span, y: j * span })
    bed.setSize(span)
    if (i) bed.scale.x *= -1
    if (j) bed.scale.y *= -1
    beds.push(bed)
  }
  ground.addChild(...beds)
  world.addChild(ground, marks, numbers, things, glow)
  app.stage.addChild(world)

  const cells = Array.from({ length: size }, (_, i) => {
    const tile = new Sprite({ texture: glaze[(i * 7 + Math.floor(i / width) * 3) % 6]!, anchor: .5 })
    const flag = new Sprite({ texture: flagTexture, anchor: { x: .5 - .2 / cellSpan, y: .5 + .1 / cellSpan }, visible: false })
    const mine = new Sprite({ texture: mineTexture, anchor: { x: .5, y: .5 + .1 / cellSpan }, visible: false })
    const number = new Text({ text: '', anchor: .5, style: { fontFamily: 'Barlow Semi Condensed', fontWeight: '600', fontSize: 80, fill: 0 } })
    numbers.addChild(number)
    return { tile, flag, mine, number, at: { x: 0, y: 0, k: 1 }, gone: 0, delay: 0 }
  })
  let sideways = false, scale = 1, clock = 0, end = 0, disposed = false, board: Board | undefined, cursor = -1

  function arrange() {
    for (const bed of beds) bed.texture = sideways ? wide : tall
    const order = cells.map((c, i) => ({ c, s: site(i, sideways) })).sort((a, b) => b.s.y - a.s.y || a.s.x - b.s.x)
    things.removeChildren()
    for (const { c, s } of order) {
      c.at = project(s.x, s.y)
      const top = project(s.x - .06, s.y, .25)
      c.flag.position.set(top.x, top.y)
      c.mine.position.set(c.at.x, c.at.y)
      c.number.position.set(c.at.x, c.at.y)
      c.number.scale.set(.0089 * c.at.k)
      for (const sprite of [c.flag, c.mine]) sprite.setSize(cellSpan * c.at.k)
      things.addChild(c.tile, c.mine, c.flag)
    }
  }
  function outline(g: Graphics, i: number, reach: number, z: number) {
    const { x, y } = site(i, sideways)
    return g.poly([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => project(x + a! * reach, y + b! * reach, z)))
  }
  function draw() {
    if (disposed) return
    for (const c of cells) {
      const u = c.gone ? Math.min(1, Math.max(0, (clock - c.delay) / liftMs)) : 0
      c.tile.visible = u < 1
      c.tile.alpha = 1 - u * u
      c.tile.setSize(cellSpan * c.at.k * (1 + .16 * u))
      c.tile.position.set(c.at.x, c.at.y - .55 * u)
      c.tile.rotation = u * .12 * (c.at.x > 0 ? 1 : -1)
      c.number.visible = u > .2
    }
    app.render()
  }
  arrange()
  return {
    layout(screen: Rect, area: Rect) {
      app.renderer.resize(screen.width, screen.height)
      const to = fit(area)
      if (to.sideways !== sideways) { sideways = to.sideways; arrange() }
      scale = to.scale
      world.scale.set(scale)
      world.position.set(to.x, to.y)
      this.show(board, cursor)
    },
    /** `from` is the tile that was pressed. Tiles lift off in the order the opening spreads from it. */
    show(b: Board | undefined, at: number, from = -1) {
      board = b
      cursor = at
      if (!b) return draw()
      const mines = new Set(b.mines), open = new Set(b.open), origin = from >= 0 ? site(from, sideways) : undefined
      if (origin) { clock = 0; end = 0 }
      cells.forEach((c, i) => {
        const now = open.has(i) || b.hit === i
        if (now && !c.gone) {
          const s = site(i, sideways)
          c.delay = origin ? Math.hypot(s.x - origin.x, s.y - origin.y) * 38 : -liftMs
          end = Math.max(end, c.delay + liftMs)
        } else if (now && origin) c.delay = -liftMs
        c.gone = Number(now)
        const n = now && b.hit !== i ? count(mines, i) : 0
        c.number.text = n || ''
        c.number.style.fill = ink[n]!
        c.flag.visible = b.flags.includes(i) && !now
        c.mine.visible = b.hit === i
      })
      marks.clear(); glow.clear()
      if (b.hint) {
        for (const i of b.hint.clues) outline(marks, i, .48, 0).fill({ color: 0xf3b63f, alpha: .75 })
        for (const i of b.hint.cells) if (!open.has(i)) outline(glow, i, .37, .27).stroke({ color: b.hint.mine ? 0xe8432c : 0xffffff, width: .08 })
      }
      if (cursor >= 0) outline(glow, cursor, .5, open.has(cursor) ? 0 : .27).stroke({ color: 0x1f1a14, width: .06 })
      draw()
    },
    advance(ms: number) { clock += ms; return clock >= end },
    finish() { clock = Math.max(clock, end) },
    hit(x: number, y: number) {
      const px = (x - world.x) / scale, py = (y - world.y) / scale
      let best = -1, least = .62 ** 2
      cells.forEach(({ at }, i) => {
        const d = (px - at.x) ** 2 + (py - at.y + (board?.open.includes(i) ? 0 : .08)) ** 2
        if (d < least) { least = d; best = i }
      })
      return best
    },
    get sideways() { return sideways },
    draw,
    dispose() { disposed = true },
  }
}
