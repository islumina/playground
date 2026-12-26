import { Container, Graphics, RenderTexture, Sprite, type GenerateTextureOptions, type Texture } from 'pixi.js'
import { test, expect } from 'vitest'
import { createView, project } from '../view'
import { createSim, levels } from '../sim'
import { play } from '../bot'

function testApp() {
  const textures: Texture[] = []
  return {
    stage: new Container(), render() { }, textures,
    renderer: {
      generateTexture({ frame, resolution }: GenerateTextureOptions) {
        if (!frame || !resolution) throw new Error('Expected an explicit frame and resolution')
        expect(frame.x).toBe(-frame.width / 2)
        expect(frame.y).toBe(-frame.height / 2)
        const texture = RenderTexture.create({ width: frame.width, height: frame.height, resolution })
        textures.push(texture)
        return texture
      }
    }
  }
}

test('every map returns all entities and pooled sprites', () => {
  const sim = createSim(), app = testApp()
  const { stage } = app
  const view = createView(app)
  let clears = 0, peak = 0
  for (const input of play('campaign', createSim())) {
    sim.step(input)
    const s = sim.state()
    if (s.time % 7 === 0 || s.phase !== 'wave') {
      view.draw(s, .5)
      expect(view.alive()).toBe(s.creeps.length + s.shots.length)
      peak = Math.max(peak, view.alive())
    }
    if (s.phase === 'cleared' || s.phase === 'victory') {
      expect(peak).toBeGreaterThan(0)
      expect(view.alive()).toBe(0)
      expect(sim.size()).toBe(0)
      peak = 0
      clears++
    }
  }
  expect(clears).toBe(3)
  view.dispose()
  stage.destroy({ children: true })
  sim.dispose()
})

test('crowd fills and releases 2500 views', () => {
  const sim = createSim(true), app = testApp()
  const { stage } = app
  const view = createView(app, true)
  expect(app.textures).toHaveLength(1)
  const sources = app.textures.map(texture => texture.source)
  expect(sources.map(source => source.resolution)).toEqual([4])
  const field = stage.children[3]!
  view.draw({ ...sim.state(), creeps: [], shots: [] }, .5)
  const scenery = new Set(field.children)
  view.draw(sim.state(), .5)
  const initial = field.children.length
  sim.step('tick')
  view.draw(sim.state(), .5)
  expect(field.children.length).toBe(initial)
  expect(field.children.every((item, i, all) => !i || item.zIndex >= all[i - 1]!.zIndex)).toBe(true)
  expect(app.textures).toHaveLength(1)
  const sprites = field.children.filter(item => !scenery.has(item))
  expect(sprites).toHaveLength(2500)
  expect(sprites.every(item => item instanceof Sprite && sources.includes(item.texture.source))).toBe(true)
  expect(view.alive()).toBe(2500)
  view.dispose()
  expect(app.textures.every(texture => texture.destroyed)).toBe(true)
  expect(sources.every(source => source.destroyed)).toBe(true)
  expect(stage.children.length).toBe(3)
  stage.destroy({ children: true })
  sim.dispose()
})

test('runner alpha places the first imp between its last two positions', () => {
  const sim = createSim(), app = testApp()
  const { stage } = app
  const view = createView(app)
  sim.step('next')
  sim.step('start')
  sim.step('tick')
  const s = sim.state()
  const c = s.creeps[0]!
  expect(c.x).not.toBe(c.ox)
  view.draw(s, .25)
  const imp = stage.children[3]!.children.find(item => item.x === c.ox + (c.x - c.ox) * .25)
  expect(imp?.y).toBe(120 + .8 * c.y)
  const ground = stage.children[0]
  if (!(ground instanceof Graphics)) throw Error('Expected terrain')
  const road = ground.context.instructions.find(i => i.action === 'stroke')
  expect(road?.data.path.bounds.minY).toBe(imp?.y)
  view.dispose()
  stage.destroy({ children: true })
  sim.dispose()
})

test('overlapping imp passes from behind the tower to its front between ticks', () => {
  const sim = createSim(), app = testApp(), view = createView(app)
  sim.step('next')
  sim.step({ type: 'build', pad: 0, gun: 'arrow' })
  sim.step('start')
  sim.step('tick')
  const s = sim.state(), pad = levels[0]!.pads[0]!
  Object.assign(s.creeps[0]!, { x: pad.x + 1, ox: pad.x + 1, oy: pad.y - 2, y: pad.y + 2 })
  const field = app.stage.children[3]!
  for (const alpha of [.75, .25, .75]) {
    view.draw(s, alpha)
    const pair = field.children.filter(item => item.x === pad.x || item.x === pad.x + 1)
    expect(pair.map(item => item.x)).toEqual(alpha < .5 ? [261, 260] : [260, 261])
    expect(pair.find(item => item.x === pad.x)?.position.x).toBe(project(pad).x)
    expect(pair.find(item => item.x === pad.x)?.position.y).toBe(project(pad).y)
  }
  view.dispose()
  app.stage.destroy({ children: true })
  sim.dispose()
})

test('projected site buttons stay separate on a 390 px screen', () => {
  const scale = 390 * .94 / 720
  const size = Math.max(44, 720 * scale * .11)
  for (const { pads } of levels) {
    const points = pads.map(project)
    points.forEach((p, i) => {
      expect(p).toEqual({ x: pads[i]!.x, y: 120 + pads[i]!.y * .8 })
      for (const q of points.slice(i + 1))
        expect(Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) * scale).toBeGreaterThan(size)
    })
  }
})
