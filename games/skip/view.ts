import lakeUrl from './assets/lake.webp'
import { Assets, Graphics, Sprite, type Application, type Texture } from 'pixi.js'
import { clamp, cover, grain, mix, paint } from '../../src/table/paint'
import type { View } from '../../src/table/Table.svelte'
import { share, size, spot, touches } from './path'
import type { Bet, Round } from './rules'

const pebble = () => paint(128, 84, pen => {
  pen.translate(64, 42)
  const body = new Path2D('M-56 4C-58 -16 -30 -31 2 -31C34 -31 57 -17 56 2C55 21 28 30 -4 30C-34 30 -54 22 -56 4Z')
  pen.fillStyle = '#5f6469'
  pen.fill(body)
  pen.save()
  pen.clip(body)
  pen.fillStyle = '#8f9498'
  pen.beginPath()
  pen.ellipse(-4, -13, 50, 20, -.05, 0, Math.PI * 2)
  pen.fill()
  pen.fillStyle = '#b4b7b6'
  pen.beginPath()
  pen.ellipse(-14, -20, 30, 8, -.12, 0, Math.PI * 2)
  pen.fill()
  for (let i = 0; i < 160; i++) {
    pen.fillStyle = grain(i) > .5 ? '#ffffff30' : '#1c222838'
    pen.fillRect(mix(-58, 58, grain(i + .3)), mix(-32, 32, grain(i + .7)), 1 + grain(i + .1) * 4, 1.4)
  }
  pen.restore()
})

export async function createView(app: Application, play: (name: 'skip' | 'sink') => void, tell: (at: number | null) => void): Promise<View<Bet, Round>> {
  const picture = await Assets.load<Texture>(lakeUrl)
  const lake = new Sprite(picture), rings = new Graphics(), float = new Graphics(), texture = pebble()
  const stone = new Sprite({ texture, anchor: { x: .5, y: .5 }, visible: false })
  app.stage.addChild(lake, rings, float, stone)

  let time = 0, clock = Infinity, target = 200
  let marks: { at: number, time: number }[] = [], heard = 0, end = 0
  let unitSize = 1

  const screen = (at: number) => {
    const { x, y } = spot(at)
    return { x: lake.x + x * lake.width, y: lake.y + y * lake.height, k: size(y) * unitSize }
  }
  const still = () => clock > end + 2.6
  return {
    layout(w, h) {
      app.renderer.resize(w, h)
      cover(lake, w, h, .66, 1)
      unitSize = lake.height / 800
    },
    choose(bet) { target = bet.target },
    show({ last }, cue) {
      if (cue === 'play' && last) {
        let at = .3
        marks = touches(last.reach).map((spot, i, all) => {
          const mark = { at: spot, time: at }
          at += mix(.36, .2, i / all.length)
          return mark
        })
        end = marks.at(-1)!.time
        clock = heard = 0
      } else if (cue === 'refill') { marks = []; clock = Infinity }
      else if (last?.landed && clock < end) {
        // Ended by hand: one splash stands for all the touches that were left.
        clock = end
        heard = marks.length
        play('sink')
      }
      if (cue !== 'play') tell(null)
    },
    advance(ms) {
      time += ms / 1000
      const before = clock
      clock += ms / 1000
      while (heard < marks.length && marks[heard]!.time <= clock) {
        play(heard === marks.length - 1 ? 'sink' : 'skip')
        heard++
      }
      if (clock < end) {
        const next = marks.findIndex(mark => mark.time > clock), to = marks[next]!, from = marks[next - 1] ?? { at: 0, time: 0 }
        tell(mix(from.at, to.at, (clock - from.time) / (to.time - from.time)))
      }
      return before < end ? clock >= end : still()
    },
    finish() { clock = Math.max(clock, end + .5); heard = marks.length },
    draw() {
      rings.clear()
      for (const [i, mark] of marks.entries()) {
        const age = clock - mark.time
        if (age < 0) break
        const { x, y, k } = screen(mark.at), last = i === marks.length - 1
        for (const [late, wide] of last ? [[0, 1.5], [.22, 1.1], [.45, .7]] as const : [[0, 1], [.16, .55]] as const) {
          const t = clamp((age - late) / (last ? 2.6 : 2))
          if (t <= 0) continue
          const r = (10 + 95 * wide * t ** .6) * k, fade = (1 - t) ** 1.4
          rings.ellipse(x, y + k * 1.5, r, r * .27).stroke({ width: Math.max(.8, 3 * k), color: 0x3f5260, alpha: .5 * fade })
          rings.ellipse(x, y, r, r * .27).stroke({ width: Math.max(.7, 2.4 * k), color: 0xf4f7f5, alpha: .85 * fade })
        }
        // Drops thrown up by the touch.
        if (age < .4) for (let d = 0; d < (last ? 11 : 6); d++) {
          const a = grain(i * 17 + d), t = age / .4, high = (last ? 60 : 30) * (.5 + grain(d + i))
          rings.circle(x + (a - .5) * 70 * k * t, y - (high * 4 * t * (1 - t)) * k, Math.max(.6, 2.6 * k * (1 - t))).fill({ color: 0xf4f7f5, alpha: .9 })
        }
      }

      // A cork float rides where the chosen distance is.
      const at = screen(share(target)), k = Math.max(.42, at.k), bob = Math.sin(time * 2) * 1.4 * k
      float.clear()
        .ellipse(at.x, at.y + 2 * k, 26 * k, 6 * k).stroke({ width: Math.max(.7, 1.6 * k), color: 0xf4f7f5, alpha: .6 })
        .rect(at.x - 1.6 * k, at.y - 58 * k + bob, 3.2 * k, 46 * k).fill(0x33302b)
        .poly([at.x + 1 * k, at.y - 58 * k + bob, at.x + 27 * k, at.y - 49 * k + bob, at.x + 1 * k, at.y - 40 * k + bob]).fill(0xc2452f)
        .ellipse(at.x, at.y - 5 * k + bob * .5, 12 * k, 9 * k).fill(0xb98a55)
        .rect(at.x - 12 * k, at.y - 7 * k + bob * .5, 24 * k, 4 * k).fill(0xf1ebdc)

      stone.visible = clock < end
      if (stone.visible) {
        const next = marks.findIndex(mark => mark.time > clock), to = marks[next]!, from = marks[next - 1] ?? { at: -.06, time: 0 }
        const t = (clock - from.time) / (to.time - from.time), { x, y, k } = screen(Math.max(0, mix(from.at, to.at, t)))
        const high = next ? 46 * .93 ** next : 130 * (1 - t)
        const lift = next ? high * 4 * t * (1 - t) : high
        rings.ellipse(x, y, 20 * k, 5 * k).fill({ color: 0x1f2c36, alpha: .35 })
        stone.position.set(x, y - (lift + 5) * k)
        stone.scale.set(.42 * k, .36 * k)
        stone.rotation = Math.sin(clock * 26) * .13 - .06
      }
      app.render()
    },
    dispose() { texture.destroy(true) },
  }
}
