import { Container } from 'pixi.js'
import { expect, test, vi } from 'vitest'
import { createSim } from '../sim'
import { createView } from '../view'

test('the sim finishes before the view, which presents both pushes and cancels undo', () => {
  const raf = vi.fn<(callback: FrameRequestCallback) => number>(() => 17)
  vi.stubGlobal('requestAnimationFrame', raf)
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const app = { stage: new Container(), render: vi.fn() }
  const sim = createSim()
  try {
    const view = createView(app, false)
    sim.step('next')
    view.show(sim.state())
    for (let i = 0; i < 2; i++) {
      sim.step('right')
      view.show(sim.state())
    }
    expect(sim.state().phase).toBe('cleared')
    expect(app.render).toHaveBeenCalledTimes(1)
    const now = performance.now()
    raf.mock.calls[0]![0](now + 120)
    expect(app.render).toHaveBeenCalledTimes(2)
    raf.mock.calls[1]![0](now + 241)
    expect(app.render).toHaveBeenCalledTimes(3)
    expect(raf).toHaveBeenCalledTimes(2)
    sim.step('undo')
    view.show(sim.state())
    expect(raf).toHaveBeenCalledTimes(3)
    view.dispose()
    expect(cancelAnimationFrame).toHaveBeenCalledWith(17)
  } finally {
    vi.unstubAllGlobals()
    sim.dispose()
    app.stage.destroy({ children: true })
  }
})

test('arrow directions move the worker one projected tile and stop at a wall', () => {
  const stage = new Container()
  const sim = createSim()
  const view = createView({ stage, render() {} }, true)
  try {
    for (const [input, x, y] of [
      ['next', 200, 290], ['up', 200, 230], ['up', 200, 230],
      ['right', 280, 230], ['left', 200, 230], ['down', 200, 290],
    ] as const) {
      sim.step(input)
      view.show(sim.state())
      expect(stage.getChildByLabel('worker', true)).toMatchObject({ x, y })
    }
  } finally {
    sim.dispose()
    stage.destroy({ children: true })
  }
})

test('overlapping worker and crate paint back to front during a vertical push', () => {
  const stage = new Container()
  const sim = createSim(1)
  const raf = vi.fn<(callback: FrameRequestCallback) => number>(() => 1)
  vi.stubGlobal('requestAnimationFrame', raf)
  vi.spyOn(performance, 'now').mockReturnValue(0)
  try {
    const view = createView({ stage, render() {} }, false)
    sim.step('next')
    view.show(sim.state())
    sim.step('up')
    view.show(sim.state())
    raf.mock.calls[0]![0](60)
    const box = stage.getChildByLabel('crate', true)!
    const player = stage.getChildByLabel('worker', true)!
    expect([box.y, player.y]).toEqual([245, 305])
    expect(box.getBounds().bottom).toBeGreaterThan(player.getBounds().top)
    expect(box.x).toBe(player.x)
    expect(player.parent?.children.map(child => child.label)).toEqual(['crate', 'worker'])
    expect([box.zIndex, player.zIndex]).toEqual([box.y, player.y])
  } finally {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    sim.dispose()
    stage.destroy({ children: true })
  }
})
