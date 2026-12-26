import { Container, Graphics, Sprite, type Application } from 'pixi.js'
import { createPool } from 'aipooljs'
import { createSpriteAnimator } from 'aispritejs'
import { still } from '../../src/ui/still'
import { guns, levels, type State } from './sim'
import { atlas, cream, gold, ink, terrain } from './art'

type Point = { x: number, y: number }
export function project({ x, y }: Point) {
  return { x, y: 120 + .8 * y }
}

function interpolate(p: Point & { ox: number, oy: number }, alpha: number) {
  return project({ x: p.ox + (p.x - p.ox) * alpha, y: p.oy + (p.y - p.oy) * alpha })
}

type ViewApp = Pick<Application, 'stage' | 'render'> & {
  renderer: Pick<Application['renderer'], 'generateTexture'>
}

export function createView(app: ViewApp, crowd = false) {
  const art = atlas(app.renderer)
  const ground = app.stage.addChild(new Graphics())
  const bases = app.stage.addChild(new Graphics())
  const shadows = app.stage.addChild(new Container())
  const field = app.stage.addChild(new Container())
  const fx = app.stage.addChild(new Graphics())
  const walk = createSpriteAnimator({
    inputs: {}, initial: 'walk', defaultFrameDuration: 150,
    states: { walk: { animation: 'walk', loop: true } }, animations: { walk: ['left', 'right'] }, transitions: []
  })
  function pair() {
    return { body: new Sprite(), shade: new Sprite(art.frames[art.shadow]!) }
  }
  type Pair = ReturnType<typeof pair>
  const items: Pair[] = [], scenery: Pair[] = [], sites: Pair[] = []
  const pool = createPool({
    size: crowd ? 2500 : 64,
    create() {
      const item = pair()
      items.push(item)
      return item
    },
    reset({ body, shade }) { body.removeFromParent(); shade.removeFromParent() },
  })
  function attach(item: Pair) {
    field.addChild(item.body)
    shadows.addChild(item.shade)
    return item
  }
  function place({ body, shade }: Pair, frame: number, p: Point, scale: number, size: number, height?: number) {
    body.texture = art.frames[frame]!
    body.anchor.copyFrom(body.texture.defaultAnchor!)
    body.position.set(p.x, p.y - (height ?? 0))
    body.zIndex = p.y
    body.scale.set(scale)
    body.rotation = 0
    const offset = height === undefined ? size * 7 : 0
    shade.position.set(p.x + offset, p.y + offset * .6)
    shade.scale.set(size)
  }
  function clear(items: Pair[]) {
    for (const { body, shade } of items) { body.destroy(); shade.destroy() }
    items.length = 0
  }
  function landscape(map: number) {
    clear(scenery)
    sites.length = 0
    terrain(ground, map)
    const { routes, pads } = levels[map]!
    function fixed() {
      const item = attach(pair())
      scenery.push(item)
      return item
    }
    const nodes = routes[0]!.nodes
    const rift = fixed()
    place(rift, art.rift, project(nodes[0]!), 1, 2)
    rift.body.zIndex -= 1
    place(fixed(), art.keep, project(nodes.at(-1)!), 1, 2)
    for (const pad of pads) {
      const item = fixed()
      sites.push(item)
      place(item, art.towers.arrow[0]!, project(pad), 1, 1.9)
    }
    const road = routes.flatMap(r => Array.from({ length: Math.ceil(r.length / 16) }, (_, i) => r.position(i * 16)))
    for (let i = 0; i < 210; i++) {
      const x = i * 97 % 727, y = (i * i * 7 + 43 * i) % 601
      const scale = .52 + (i % 8) * .07
      if (road.some(p => Math.abs(p.x - x) < 57 && y > p.y - 49 && y < p.y + 94 * scale + 30)
        || pads.some(p => Math.abs(p.x - x) < 63 && y > p.y - 94 && y < p.y + 132)) continue
      place(fixed(), art.trees[map]!, project({ x, y }), scale, scale * 1.5)
    }
  }
  const active: Pair[] = []
  let map = -1
  function draw(s: State, alpha: number, site = 0) {
    if (s.map !== map) landscape(map = s.map)
    const { pads, routes } = levels[map]!
    bases.clear()
    fx.clear()
    const focus = project(pads[site]!)
    const range = guns[s.towers[site]?.gun ?? 'arrow'].range
    if (s.phase === 'building' || s.phase === 'wave') {
      bases.ellipse(focus.x, focus.y, range, range * .8).fill({ color: cream, alpha: .06 }).stroke({ width: 2, color: cream, alpha: .55 })
    }
    pads.forEach((pad, i) => {
      const { x, y } = project(pad), item = sites[i]!, t = s.towers[i]
      bases.ellipse(x, y + 6, 35, 27).fill(ink).ellipse(x, y, 34, 27).fill(0x274153).stroke({ width: 3, color: cream })
      item.body.visible = item.shade.visible = !!t
      if (t) place(item, art.towers[t.gun][t.rank - 1]!, { x, y }, .82, 1.9)
      else bases.rect(x - 14, y - 3, 28, 6).rect(x - 3, y - 12, 6, 24).fill(cream)
      if (i === site) {
        if (t) fx.moveTo(x - 35, y).bezierCurveTo(x - 35, y + 37, x + 35, y + 37, x + 35, y)
        else fx.ellipse(x, y, 35, 28)
        fx.stroke({ width: 5, color: gold })
      }
    })
    for (const b of s.blasts) {
      const t = (s.time - b.at + alpha) / 8
      const size = still ? 1 : t
      const { x, y } = project(b)
      bases.context.save().scale(1, .8).translate(x, y).star(0, 0, 12, 85 * size, 55 * size).fill({ color: gold, alpha: 1 - t })
        .circle(0, 0, 85 * size).stroke({ width: 7, color: cream, alpha: 1 - t }).restore()
    }
    walk.reset()
    walk.update((s.time % 6) * 50)
    const frame = walk.activeFrameKey === 'left' ? 0 : 1
    let count = 0
    function next() {
      if (count === active.length) active.push(attach(pool.acquire()))
      return active[count++]!
    }
    const targets = new Map<number, Point>()
    for (const c of s.creeps) {
      targets.set(c.id, c)
      const scale = crowd ? .45 : c.kind === 3 ? 1.45 : 1
      const { x, y } = interpolate(c, alpha)
      const ahead = routes[c.lane]!.position(c.distance + .1)
      const face = ahead.x !== c.x ? 2 : ahead.y > c.y ? 0 : 1
      const item = next()
      place(item, art.walk[c.kind]![face]![frame]!, { x, y }, scale, scale)
      if (ahead.x < c.x) item.body.scale.x *= -1
      if (crowd) continue
      if (c.slow) bases.ellipse(x, y, 25 * scale, 20 * scale).stroke({ width: 4, color: guns.frost.colour })
      const h = y - (c.kind === 3 ? 87 : 51)
      fx.rect(x - 20, h, 40, 7).fill(ink).rect(x - 19, h + 1, 38 * c.hp / c.max, 5).fill(0x82f4a7)
    }
    for (const p of s.shots) {
      const item = next(), pos = interpolate(p, alpha), target = targets.get(p.target) ?? p
      const dx = target.x - pos.x, dy = project(target).y - pos.y
      const remaining = Math.hypot(dx, dy / .8)
      // A snapshot has no launch tick. Estimate distance flown from the firing pad.
      let travelled = guns[p.gun].range
      pads.forEach((pad, i) => {
        if (s.towers[i]?.gun === p.gun || crowd)
          travelled = Math.min(travelled, Math.hypot(pos.x - pad.x, (pos.y - project(pad).y) / .8))
      })
      const t = remaining / Math.max(1, remaining + travelled)
      const lift = (42 * t + 176 * t * (1 - t)) * (crowd ? .6 : 1)
      place(item, art.bolts[p.gun], pos, crowd ? .55 : 1, crowd ? .26 : .52, lift)
      item.body.rotation = Math.atan2(dy + t * (218 - 352 * t), dx)
    }
    while (active.length > count) pool.release(active.pop()!)
    field.sortChildren()
    app.render()
  }
  return {
    draw, alive: () => pool.alive, dispose() {
      pool.drain()
      pool.dispose()
      clear(items)
      clear(scenery)
      field.destroy()
      shadows.destroy()
      art.dispose()
      walk.dispose()
    }
  }
}
