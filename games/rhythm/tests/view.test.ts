import { song } from '../chart'
import { Container } from 'pixi.js'
import { expect, test, vi } from 'vitest'
import { play } from '../bot'
import { createSim } from '../sim'
import { createView } from '../view'

test('interpolate the calibrated position and reuse views across the whole chart', () => {
  const app = { stage: new Container(), render: vi.fn() }
  const view = createView(app)
  const sim = createSim(song, 100)
  try {
    sim.step('hard')
    sim.step('ready')
    sim.step({ songMs: 1900 })
    const from = sim.state()
    sim.step({ songMs: 2100 })
    const to = sim.state()
    view.draw(to, from, 0)
    const nodes = [...app.stage.children]
    const first = nodes.filter(g => g.visible).sort((a, b) => b.y - a.y)[0]!
    const y = first.y
    expect(y).toBeCloseTo(92 + 399 * 399 / (399 + 64))
    view.draw(to, from, .5)
    expect(first.y).toBeCloseTo(92 + 399 * 399 / (399 + 32))
    view.draw(to, from, 1)
    expect(first.y).toBeCloseTo(491)
    for (const hit of play(song, 'hard', 100)) {
      sim.step(hit)
      const state = sim.state()
      view.draw(state, state, 1)
    }
    expect(app.stage.children.length).toBe(nodes.length)
    expect(new Set(app.stage.children)).toEqual(new Set(nodes))
    expect(app.stage.children.filter(g => g.visible)).toHaveLength(2)
  } finally {
    sim.dispose()
    view.dispose()
    app.stage.destroy({ children: true })
  }
})

test('overlapping F notes at 15750 and 16000 ms paint far to near', () => {
  const stage = new Container()
  const view = createView({ stage, render: vi.fn() })
  const sim = createSim(song)
  try {
    sim.step('hard')
    sim.step('ready')
    for (const hit of play(song, 'hard')) if (hit.songMs <= 13500) sim.step(hit)
    sim.step({ songMs: 13500 })
    view.draw(sim.state(), sim.state(), 1)
    const pair = stage.children.filter(g => g.visible && g.y > 220 && g.y < 240 && g.x > 180 && g.x < 200)
    expect(pair).toHaveLength(2)
    const far = pair[0]!, near = pair[1]!
    expect(far.y).toBeLessThan(near.y)
    expect(far.x - near.x).toBeLessThan(39 * near.scale.x)
    expect(near.y - far.y).toBeLessThan(16 * (far.scale.y + near.scale.y))
  } finally {
    sim.dispose()
    view.dispose()
    stage.destroy({ children: true })
  }
})

test('all four pad centres meet calibrated perfect hits at .32 px per ms', () => {
  const stage = new Container()
  const view = createView({ stage, render: vi.fn() })
  const sim = createSim(song, 80)
  try {
    sim.step('hard')
    sim.step('ready')
    const lanes = new Set<number>()
    for (const hit of play(song, 'hard', 80)) {
      if (hit.down) {
        sim.step({ songMs: hit.songMs - 1 })
        view.draw(sim.state(), sim.state(), 1)
        const head = stage.children.find(g => g.visible && g.y > 490)!
        const y = head.y
        sim.step({ songMs: hit.songMs })
        view.draw(sim.state(), sim.state(), 1)
        expect(head.x).toBe(50 + hit.lane * 100)
        expect(head.y).toBe(491)
        expect(head.y - y).toBeCloseTo(.32, 3)
        lanes.add(hit.lane)
      }
      sim.step(hit)
      if (hit.down) expect(sim.events()).toEqual(['perfect'])
      if (lanes.size === 4) break
    }
    expect(lanes.size).toBe(4)
  } finally {
    sim.dispose()
    view.dispose()
    stage.destroy({ children: true })
  }
})
