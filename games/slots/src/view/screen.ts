import { Assets, Container, Graphics, Sprite, type Application, type Texture } from 'pixi.js'
import type { GameMath, Round } from '../core/types.ts'
import { createBoard } from './board.ts'
import { createClock } from './clock.ts'
import { softLight } from './paint.ts'
import { createShow, type ShowEvents } from './show.ts'
import { createSparks } from './sparks.ts'
import type { Theme } from './theme.ts'

/** Free space for the board, in pixels of the canvas. */
export interface Room { x: number, y: number, width: number, height: number }

export async function createScreen(app: Application, options: {
  math: GameMath, theme: Theme, still: boolean
  emit: <K extends keyof ShowEvents>(type: K, payload: ShowEvents[K]) => void
  amount: (hundredths: number) => string
}) {
  const { math, theme, still, emit, amount } = options
  const extras = theme.extras ?? {}
  const [backdrop, symbols, extraTextures] = await Promise.all([
    Assets.load<Texture>(theme.backdrop),
    Promise.all(theme.symbols.map(url => Assets.load<Texture>(url))),
    Promise.all(Object.entries(extras).map(async ([name, url]) => [name, await Assets.load<Texture>(url)] as const)),
  ])
  const clock = createClock()
  const root = new Container()
  const behind = new Sprite(backdrop)
  behind.anchor.set(theme.focus.x, theme.focus.y)
  const stage = new Container()
  const layers = { back: new Container(), under: new Container(), tokens: new Container(), over: new Container() }
  const mask = new Graphics()
  const sparkLayer = new Container()
  stage.addChild(layers.back, layers.under, layers.tokens, layers.over, sparkLayer, mask)
  root.addChild(behind, stage)
  app.stage.addChild(root)
  const light = softLight()
  const dot = softLight('rgba(255,255,255,1)', 'rgba(255,255,255,0)')
  const scenery = theme.scenery(layers, { backdrop, extras: Object.fromEntries(extraTextures) }, clock)
  if (theme.window) {
    const { x, y, width, height } = theme.window
    mask.rect(x, y, width, height).fill(0xffffff)
    layers.tokens.mask = mask
  } else mask.visible = false
  const board = createBoard({ theme, textures: symbols, layers, clock, columns: math.columns, rows: math.rows, glow: light })
  const sparks = createSparks(sparkLayer, dot, theme.spark)
  const walker = theme.walker?.(layers, Object.fromEntries(extraTextures), clock, math) ?? null
  const show = createShow({
    math, theme, board, clock, scenery, walker, amount,
    emit(type, payload) {
      if (type === 'burst') { const b = payload as ShowEvents['burst']; if (!still) sparks.burst(b.x, b.y, b.count) }
      emit(type, payload)
    },
  })

  let time = 0
  const eye = { x: 0, y: 0 }
  const target = { x: 0, y: 0 }
  let cover = 1
  let place = { x: 0, y: 0 }
  return {
    clock,
    show: (round: Round) => show(round),
    rest: (grid: readonly number[]) => board.set(grid),
    /** Pointer position from -1 to 1. */
    look(x: number, y: number) { if (!still) { target.x = x; target.y = y } },
    layout(width: number, height: number, room: Room) {
      app.renderer.resize(width, height)
      const scale = Math.min(room.width / theme.board.width, room.height / theme.board.height)
      stage.scale.set(scale)
      place = { x: room.x + (room.width - theme.board.width * scale) / 2, y: room.y + (room.height - theme.board.height * scale) / 2 }
      const middle = { x: place.x + theme.board.width * scale / 2, y: place.y + theme.board.height * scale * theme.horizon }
      // Large enough to reach every edge from the focus point, with a little spare for the sway.
      const { x, y } = theme.focus
      cover = 1.04 * Math.max(middle.x / (backdrop.width * x), (width - middle.x) / (backdrop.width * (1 - x)),
        middle.y / (backdrop.height * y), (height - middle.y) / (backdrop.height * (1 - y)),
        theme.board.width * scale * theme.spread / backdrop.width)
      behind.position.set(middle.x, middle.y)
      behind.scale.set(cover)
      stage.position.set(place.x, place.y)
    },
    update(ms: number) {
      time += ms
      const drift = still ? 0 : .18
      eye.x += (target.x * .8 + Math.sin(time / 3900) * drift - eye.x) * Math.min(1, ms / 260)
      eye.y += (target.y * .8 + Math.cos(time / 5100) * drift - eye.y) * Math.min(1, ms / 260)
      clock.update(ms)
      board.update(eye)
      walker?.update(eye)
      scenery.update(ms, eye)
      sparks.update(ms)
      behind.pivot.set(eye.x * 9 / cover, eye.y * 6 / cover)
    },
    draw: () => app.render(),
    dispose() {
      clock.clear()
      layers.tokens.mask = null
      board.dispose()
      sparks.dispose()
      root.destroy({ children: true })
      light.destroy(true)
      dot.destroy(true)
    },
  }
}
export type Screen = Awaited<ReturnType<typeof createScreen>>
