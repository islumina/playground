import { Container, Graphics, RenderTexture, Sprite } from 'pixi.js'
import { test, expect } from 'vitest'
import { sheet } from '../actors'
import { expand } from '../bot'
import { levels, tile } from '../levels'
import { bug, camera, createSim, ferryX, physics, type Input } from '../sim'
import { solutions } from '../solutions'
import { createView } from '../view'

test('Pixi adapter matches independent motion predicates on every step and after death', () => {
  const texture = RenderTexture.create({ width:400,height:80,resolution:2 })
  const atlas = sheet({ generateTexture: () => texture })
  const hare = atlas.actor('hare'), beetle = atlas.actor('bug')
  const seen = new Set<string>()
  const sim = createSim()
  const inputs: Input[] = [...solutions.flatMap(expand),'next',...Array<Input>(200).fill('right'),'next','left']
  for (const input of inputs) {
    sim.step(input)
    const s = sim.state()
    hare.sync(s)
    const expected = s.dead ? 'dead' : s.grounded ? s.vx === 0 ? 'idle' : 'run' : s.vy < 0 ? 'rise' : 'fall'
    seen.add(hare.anim.activeFrameKey)
    expect(hare.anim.activeState).toBe(expected)
    expect(hare.sprite.texture.label).toBe(hare.anim.activeFrameKey)
    expect(hare.sprite.texture.source).toBe(texture.source)
    const l = levels[s.level]!
    for (const i of l.bugs.keys()) {
      const b = bug(l,i,s)
      beetle.sync(b)
      expect(beetle.anim.activeState).toBe(b.dead ? 'dead' : 'run')
      expect(beetle.sprite.texture.label).toBe(beetle.anim.activeFrameKey)
      seen.add(beetle.anim.activeFrameKey)
    }
  }
  expect([...seen]).toEqual(expect.arrayContaining(['hareidle0','harerun1','harerise0','harefall0','haredead0','bugrun1','bugdead0']))
  for (const a of [hare,beetle]) { a.anim.dispose(); a.sprite.destroy() }
  atlas.dispose()
})

test('scene interpolates the last two steps and renders a single atlas', () => {
  const stage = new Container()
  let sheets = 0
  const view = createView({ stage, render() {}, renderer: { generateTexture() {
    sheets++
    return RenderTexture.create({ width:400,height:80,resolution:2 })
  } } })
  const sim = createSim()
  view.advance(sim.state())
  view.render(1)
  const world = stage.getChildByLabel('middle')!.children[0]!
  const hare = world.children.at(-1)
  if (!(hare instanceof Sprite)) throw Error('Missing runner')
  for (const input of expand(solutions[0]!).slice(0,100)) {
    sim.step(input)
    view.advance(sim.state())
  }
  view.render(0)
  const from = hare.x, left = world.x
  view.render(1)
  const to = hare.x, right = world.x
  expect(to).toBe(sim.state().x)
  expect(to-from).toBe(4)
  expect(right-left).toBe(-4)
  view.render(.25)
  expect(hare.x).toBe(from+1)
  expect(world.x).toBe(left-1)
  expect(hare.texture.label).toMatch(/^harerun/)
  expect(sheets).toBe(1)
  view.dispose()
  stage.destroy({children:true})
})

function frame(sim: ReturnType<typeof createSim>) {
  const stage = new Container()
  const view = createView({stage,render() {},renderer:{
    generateTexture: () => RenderTexture.create({width:400,height:80,resolution:2}),
  }})
  view.advance(sim.state())
  view.render(1)
  const back = stage.getChildByLabel('back'), front = stage.getChildByLabel('front')
  const plane = stage.getChildByLabel('middle')!
  const hare = plane.children[0]!.children.at(-1)
  if (!(back instanceof Graphics && front instanceof Graphics && hare instanceof Sprite)) throw Error('Missing layer')
  return {stage,back,front,plane,hare,dispose() {
    view.dispose()
    stage.destroy({children:true})
  }}
}

test('a hare jumping through a ledge overlaps the deck behind it and the lip in front', () => {
  const l = levels[0]!
  const sim = createSim(0,[{...l,start:{x:9.5*tile,y:l.start.y}}])
  sim.step('next')
  sim.step('jump')
  const {stage,back,plane,hare,front,dispose} = frame(sim)
  const {x,y} = hare.getGlobalPosition()
  const lip = 7*tile
  expect(y).toBeGreaterThan(lip+3)
  expect(y-physics.tall*plane.scale.y).toBeLessThan(lip-3)
  expect(back.containsPoint({x,y:lip-3})).toBe(true)
  expect(front.containsPoint({x,y:lip+3})).toBe(true)
  expect(stage.getChildIndex(back)).toBeLessThan(stage.getChildIndex(plane))
  expect(stage.getChildIndex(plane)).toBeLessThan(stage.getChildIndex(front))
  dispose()
})

test('the moving ferry keeps its collision edges and the projected feet touch its deck', () => {
  const sim = createSim(2), l = levels[2]!
  for (const input of expand(solutions[2]!)) {
    sim.step(input)
    if (sim.state().riding) break
  }
  const s = sim.state()
  expect(s.riding).toBe(true)
  const {back,front,hare,dispose} = frame(sim)
  const x = ferryX(l,s.tick)-camera(l,s), y = l.ferry!.y
  for (const d of [-1,1]) {
    const edge = x+d*physics.ferryHalf
    expect(front.containsPoint({x:edge-d*.1,y:y+.1})).toBe(true)
    expect(front.containsPoint({x:edge+d*.1,y:y+.1})).toBe(false)
  }
  expect(front.containsPoint({x,y:y-.1})).toBe(false)
  const feet = hare.getGlobalPosition()
  expect(feet.y).toBeLessThan(y)
  expect(back.containsPoint(feet)).toBe(true)
  dispose()
})
