import { Container, Graphics, Rectangle, Texture, type Application } from 'pixi.js'
import { beasts, guns, levels, type Gun } from './sim'

export const ink = 0x152538, cream = 0xfff2cd, gold = 0xffd367
const edge = { color: ink, width: 3, join: 'round' } as const

export function terrain(g: Graphics, map: number) {
  const { land, leaf, routes } = levels[map]!
  const sky = [0x89cebc, 0x87bbda, 0xfaad88][map]!
  g.clear().rect(0, 0, 720, 600).fill(land)
    .rect(0, 0, 720, 126).fill(sky)
    .circle(130, 49, 45).fill({ color: cream, alpha: .22 }).circle(130, 49, 32).fill(cream)
  for (let i = 0; i < 12; i++) {
    const x = i * 143 % 720, y = 12 + i * 23 % 65
    g.roundRect(x, y, 55 + i * 5, 5, 3).fill({ color: cream, alpha: .5 })
  }
  for (let i = 0; i < 9; i++) {
    const x = i * 100 - 30, y = 17 + (i * 37 + map * 13) % 52
    g.poly([x - 130, 125, x, y, x + 120, 125]).fill(leaf)
      .poly([x, y, x + 120, 125, x + 22, 125, x - 6, y + 32]).fill(land)
      .poly([x - 30, y + (125 - y) * .23, x, y, x + 28, y + (125 - y) * .234, x + 2, y + 14, x - 13, y + 25, x - 14, y + 15]).fill(cream)
  }
  g.rect(0, 0, 720, 125).fill({ color: sky, alpha: .45 })
  for (let i = 0; i < 95; i++) {
    const x = i * 8, y = 65 + (i * 31 % 26) + 12 * Math.sin(i / 4)
    g.poly([x - 20, 126, x, y, x + 20, 126]).fill(land)
  }
  for (let i = 0; i < 620; i++) {
    const x = i * 179 % 727, y = 126 + (i * i * 7 + 43 * i) % 477
    g.ellipse(x, y, 3 + i % 13, 2 + i % 4).fill({ color: leaf, alpha: .35 })
    if (i % 5 === 0) g.circle(x, y, 2).circle(x + 6, y - 3, 1.5).fill({ color: gold, alpha: .6 })
  }
  g.context.save().scale(1, .8).translate(0, 120)
  for (const [width, offset, color] of [[69, 0, ink], [63, 0, 0xba7956], [55, 4, 0xffdfa5], [49, 5, 0xf1c892]] as const) {
    for (const { nodes } of routes) {
      g.moveTo(nodes[0]!.x, nodes[0]!.y + offset)
      for (const p of nodes.slice(1)) g.lineTo(p.x, p.y + offset)
      g.stroke({ width, color, join: 'round', cap: 'round' })
    }
  }
  for (const route of routes) {
    for (let d = 64; d < route.length - 50; d += 96) {
      const { x, y } = route.position(d), b = route.position(d + 1)
      const u = b.x - x, v = b.y - y
      g.moveTo(x - 7 * u - 9 * v, y - 7 * v + 9 * u).lineTo(x + 4 * u, y + 4 * v).lineTo(x - 7 * u + 9 * v, y - 7 * v - 9 * u)
        .stroke({ color: 0xc58e68, width: 5 })
    }
  }
  g.restore()
}

function pine(leaf: number) {
  const g = new Graphics().roundRect(-5, -24, 10, 27, 3).fill(0x874f42).stroke(edge)
  for (let i = 0; i < 3; i++) {
    const w = 23 - i * 4, y = -13 - i * 14
    g.poly([-w, y, 0, y - 34, w, y, 0, y + 7]).fill(leaf).stroke(edge)
      .poly([0, y - 34, w, y, 0, y + 7, 4, y - 4]).fill({ color: ink, alpha: .46 })
      .poly([-w, y, 0, y - 34, -4, y - 10]).fill({ color: cream, alpha: .32 })
  }
  return g
}

function gate() {
  const g = new Graphics()
  for (const [r, color] of [[33, ink], [29, 0x923651], [24, 0xff745e], [19, ink]] as const)
    g.roundRect(-r, -r * 2, 2 * r, 2 * r + 5, r).fill(color)
  g.star(0, -29, 8, 18, 7).fill(0xff605d).star(0, -29, 4, 11, 4).fill(cream)
  for (const x of [-27, 27]) {
    g.rect(x - 7, -31, 14, 36).fill(0x655373).stroke(edge)
      .poly([x - 9, -28, x, -54, x + 9, -28]).fill(0xff8761).stroke(edge)
      .rect(x - 6, -25, 4, 26).fill(0xab8091)
  }
  return g
}

function castle() {
  const g = new Graphics().moveTo(-6, -47).lineTo(-6, -92).stroke({ color: ink, width: 5 })
    .poly([-5, -92, 25, -87, 17, -79, 25, -71, -5, -74]).fill(gold).stroke(edge)
  for (const x of [0, -22, 22]) {
    const w = x ? 11 : 18, y = x ? -36 : -57
    g.rect(x - w, y, 2 * w, 8 - y).fill(0xe2b98e).stroke(edge)
      .rect(x + 3, y, w - 4, 6 - y).fill(0xb47a65)
      .ellipse(x, y, w + 1, 5).fill(cream).stroke(edge)
      .roundRect(x - 3, y + 9, 6, 11, 3).fill(ink)
    for (const d of [-1, 0, 1]) g.rect(x + d * (w - 3) - 3, y - 8, 6, 8).fill(cream)
  }
  return g.roundRect(-11, -20, 22, 32, 10).fill(ink).rect(-11, -7, 22, 16).fill(ink)
}

function tower(gun: Gun, rank: number) {
  const g = new Graphics(), c = guns[gun].colour, y = -17 - 8 * rank
  g.ellipse(0, 3, 26, 14).fill(ink).rect(-22, y, 44, 5 - y).fill(0x63788a)
    .rect(7, y, 15, 6 - y).fill(0x39495f).rect(-19, y, 6, 5 - y).fill(0xb0bec2)
  for (let i = 0; i < rank; i++) {
    const h = -3 - 8 * i
    g.moveTo(-23, h - 4).lineTo(0, h + 2).lineTo(23, h - 4).stroke({ color: ink, width: 8 })
      .moveTo(-21, h - 4).lineTo(0, h + 2).lineTo(21, h - 4).stroke({ color: c, width: 4 })
  }
  g.ellipse(0, y, 26, 12).fill(0x32465a).stroke(edge).ellipse(0, y - 4, 25, 11).fill(c).stroke(edge)
    .ellipse(0, y - 4, 18, 7).fill(ink)
  g.context.translate(0, y - 5)
  if (gun === 'cannon') {
    g.circle(-3, -8, 15).fill(c).stroke(edge).moveTo(-1, -8).lineTo(17, -23).stroke({ color: ink, width: 23 })
      .moveTo(-1, -8).lineTo(17, -23).stroke({ color: c, width: 17 })
      .moveTo(-7, -11).lineTo(11, -26).stroke({ color: cream, width: 4 })
      .circle(17, -23, 10).fill(ink).stroke({ color: c, width: 4 })
  } else if (gun === 'arrow') {
    g.poly([-6, 1, -6, -15, -18, -11, 0, -37, 18, -11, 6, -15, 6, 1]).fill(c).stroke(edge)
      .poly([0, -34, 0, -20, -14, -14]).fill(cream)
  } else {
    g.star(0, -16, 6, 21, 10).fill(c).stroke(edge).poly([0, -29, 8, -16, 0, -3, -8, -16]).fill(cream)
      .poly([0, -29, 8, -16, 0, -3]).fill(0x449fdb)
  }
  return g
}

function creature(kind: number, step: number, face: number) {
  const g = new Graphics()
  const colour = [0xd54761, 0xed782f, 0x7662bc, 0x962650][kind]!
  const side = face === 2
  for (const d of [-1, 1]) {
    g.roundRect(d * (side ? 6 + step : 9) - 6, -10 + d * step, 12, 10, 4).fill(ink)
    const x = side ? -12 : 13 * d
    g.poly([x - 6, -24, x + (side ? -10 : 7 * d), -41, x + 6, -24]).fill(kind === 1 ? gold : cream).stroke(edge)
  }
  g.roundRect(-17, -33, 34, 28, 11).fill(colour).stroke(edge)
    .ellipse(-3, -28, 10, 4).fill({ color: cream, alpha: .3 })
    .moveTo(-13, -13).quadraticCurveTo(2, -4, 14, -14).stroke({ color: ink, alpha: .35, width: 5 })
  if (face !== 1) {
    g.roundRect(side ? 1 : -13, -24, side ? 17 : 26, 13, 6).fill(ink)
    for (const d of side ? [11] : [-6, 6]) g.circle(d, -18, 3.3).fill(cream)
  } else g.poly([-9, -22, 0, -17, 9, -22, 0, -11]).fill({ color: ink, alpha: .4 })
  if (kind === 2) g.poly([-18, -26, -11, -38, 11, -38, 18, -26, side ? 10 : 0, -22]).fill(0xbac9dd).stroke(edge)
    .poly([-10, -36, 10, -36, 14, -30, -13, -30]).fill(cream)
  if (kind === 3) g.poly([-15, -30, -18, -47, -7, -40, 0, -52, 7, -40, 18, -47, 15, -30]).fill(gold).stroke(edge)
    .circle(0, -37, 3).fill(colour)
  return g
}

export function atlas(renderer: Pick<Application['renderer'], 'generateTexture'>) {
  const sheet = new Container(), cells: { frame: Rectangle, defaultAnchor: { x: number, y: number } }[] = []
  let x = 0, y = 0, bottom = 0
  function add(g: Graphics) {
    const b = g.getLocalBounds()
    const w = Math.ceil(b.width) + 6, h = Math.ceil(b.height) + 6
    if (x + w > 512) { x = 0; y = bottom }
    g.position.set(x + 3 - b.minX, y + 3 - b.minY)
    sheet.addChild(g)
    cells.push({ frame: new Rectangle(x, y, w, h), defaultAnchor: { x: (3 - b.minX) / w, y: (3 - b.minY) / h } })
    x += w
    bottom = Math.max(bottom, y + h)
    return cells.length - 1
  }
  const walk = beasts.map((_, k) => [0, 1, 2].map(face => [-2, 2].map(step => add(creature(k, step, face)))))
  const trees = levels.map(l => add(pine(l.leaf)))
  const rift = add(gate()), keep = add(castle())
  const ranks = (gun: Gun) => [1, 2, 3].map(rank => add(tower(gun, rank)))
  const towers = { arrow: ranks('arrow'), cannon: ranks('cannon'), frost: ranks('frost') }
  const bolts = {
    arrow: add(new Graphics().poly([13, 0, -7, -7, -3, 0, -7, 7]).fill(gold).stroke(edge)),
    cannon: add(new Graphics().circle(0, 0, 9).fill(ink).stroke({ width: 3, color: guns.cannon.colour }).circle(-3, -3, 3).fill(cream)),
    frost: add(new Graphics().star(0, 0, 6, 12, 5).fill(guns.frost.colour).stroke(edge)),
  }
  const shade = new Graphics()
  for (let i = 1; i <= 8; i++) shade.ellipse(0, 0, 10 + i, 5 + i * .7).fill({ color: 0x061528, alpha: .085 })
  const shadow = add(shade)
  for (const g of sheet.children) { g.x -= 256; g.y -= bottom / 2 }
  const page = renderer.generateTexture({ target: sheet, frame: new Rectangle(-256, -bottom / 2, 512, bottom), resolution: 4, antialias: true })
  const frames = cells.map(cell => new Texture({ source: page.source, ...cell }))
  sheet.destroy({ children: true })
  return { walk, trees, rift, keep, towers, bolts, shadow, frames, dispose() {
    for (const frame of frames) frame.destroy()
    page.destroy(true)
  } }
}
