import skyUrl from './assets/sky.webp'
import { Assets, Container, Graphics, Sprite, type Application, type Texture } from 'pixi.js'
import { along, clamp, cover, grain, mix, paint } from '../../src/table/paint'
import type { View } from '../../src/table/Table.svelte'
import type { Bet, Round } from './rules'

/** Half the height of the kite's own drawing. */
const half = 150
const point = { x: 0, y: -half }, foot = { x: 0, y: half }, left = { x: -104, y: -44 }, right = { x: 104, y: -44 }

/** Paper on two bamboo sticks, painted once. */
const paper = () => paint(256, 340, pen => {
  pen.translate(128, 170)
  const face = (colour: string, ...points: { x: number, y: number }[]) => {
    pen.beginPath()
    for (const { x, y } of points) pen.lineTo(x, y)
    pen.closePath()
    pen.fillStyle = colour
    pen.fill()
  }
  const cross = { x: 0, y: -53 }
  face('#c23f30', point, right, cross)
  face('#f1e4cb', point, left, cross)
  face('#e6d5b6', right, foot, cross)
  face('#ab3227', left, foot, cross)
  pen.save()
  pen.beginPath()
  for (const { x, y } of [point, right, foot, left]) pen.lineTo(x, y)
  pen.clip()
  for (let i = 0; i < 900; i++) {
    pen.fillStyle = grain(i) > .5 ? '#fff1' : '#2a100812'
    pen.fillRect(mix(-110, 110, grain(i + .3)), mix(-half, half, grain(i + .6)), mix(8, 46, grain(i + .1)), 1.2)
  }
  pen.restore()
  pen.lineCap = pen.lineJoin = 'round'
  pen.strokeStyle = '#7c5a34'
  pen.lineWidth = 4
  pen.stroke(new Path2D(`M0 ${-half}V${half}M-104 -44Q0 -62 104 -44`))
  pen.strokeStyle = '#5a2018'
  pen.lineWidth = 2.5
  pen.stroke(new Path2D(`M0 ${-half}L104 -44L0 ${half}L-104 -44Z`))
})

export async function createView(app: Application): Promise<View<Bet, Round>> {
  const picture = await Assets.load<Texture>(skyUrl)
  const sky = new Sprite(picture), line = new Graphics(), tail = new Graphics(), kite = new Container()
  const texture = paper(), body = new Sprite({ texture, anchor: { x: .5, y: .5 } })
  kite.addChild(tail, body)
  app.stage.addChild(sky, line, kite)

  let width = 1, height = 1, time = 0, up = 0, shown: Round | null = null, since = 0, playing = false

  function place(p: number) {
    // Low over the dune at first, then up and away with the wind.
    const gust = Math.sin(time * 1.1) * .5 + Math.sin(time * 2.7 + 1) * .25, room = Math.min(width, height)
    return {
      x: width * mix(.4, .74, p) + gust * room * .02,
      y: height * mix(.62, .2, p ** .8) + Math.sin(time * 1.7) * room * .012,
      size: room / 900 * mix(1.35, .62, p ** .7),
      turn: .32 + gust * .1,
    }
  }
  return {
    layout(w, h) {
      width = w
      height = h
      app.renderer.resize(w, h)
      cover(sky, w, h, .5, 1)
    },
    show({ last, phase }, cue) {
      shown = last
      playing = phase === 'playing'
      if (cue === 'play') { since = 0; up = 0 }
      if (cue === 'win' || cue === 'lose' || cue === 'broke') since = 0
    },
    advance(ms) {
      time += ms / 1000
      since += ms / 1000
      const goal = playing && shown ? along(shown.height) : up
      up += (goal - up) * clamp(ms / 90)
      // Reeled in after a win.
      if (!playing && shown?.end === 'home') up *= 1 - clamp(ms / 700)
      return false
    },
    finish() { since = 9; up = playing && shown ? along(shown.height) : shown?.end === 'snapped' ? along(shown.height) : 0 },
    draw() {
      const at = place(up), snapped = !playing && shown?.end === 'snapped'
      const gone = snapped ? since : 0
      let { x, y, turn } = at
      if (snapped) {
        // The wind takes it: away to the right, tumbling, out of the picture.
        x += gone * width * .16 + gone ** 2 * width * .07
        y += Math.sin(gone * 2.4) * height * .05 - gone * height * .03 + gone ** 2 * height * .035
        turn += gone * 1.5 + Math.sin(gone * 5) * .5
      }
      const back = snapped && gone > 3.4 ? clamp((gone - 3.4) * 1.5) : 0
      if (back) { const home = place(0); x = home.x; y = home.y; turn = home.turn; up = 0 }
      const size = back ? place(0).size : at.size
      kite.position.set(x, y)
      kite.scale.set(size)
      kite.rotation = turn
      kite.alpha = back || 1

      tail.clear()
      const points = Array.from({ length: 26 }, (_, i) => ({ x: Math.sin(time * 4.2 - i * .42) * (3 + i * 1.5) - i * 2.4 + (snapped && !back ? Math.sin(i * .5 + gone * 6) * 22 : 0), y: half + i * 11 }))
      tail.moveTo(0, half)
      for (const { x, y } of points) tail.lineTo(x, y)
      tail.stroke({ width: 3, color: 0x6d5236 })
      for (let i = 3; i < 26; i += 4) {
        const { x, y } = points[i]!, lean = Math.cos(time * 4.2 - i * .42) * .5, a = Math.cos(lean) * 19, b = Math.sin(lean) * 19
        tail.poly([x, y, x - a, y - b - 9, x - a, y - b + 9]).poly([x, y, x + a, y + b - 9, x + a, y + b + 9]).fill(i % 8 === 3 ? 0xc23f30 : 0xf1e4cb)
      }

      line.clear()
      const hand = { x: width * .12, y: height * 1.02 }
      const c = Math.cos(turn), s = Math.sin(turn), tie = { x: x + 44 * size * s, y: y - 44 * size * c }
      const thick = Math.max(1, Math.min(width, height) / 420)
      if (!snapped || back) {
        const sag = Math.min(width, height) * mix(.05, .12, up)
        line.moveTo(hand.x, hand.y).quadraticCurveTo((hand.x + tie.x) / 2 + sag * .5, (hand.y + tie.y) / 2 + sag, tie.x, tie.y)
          .stroke({ width: thick, color: 0x3a3a38, alpha: .75 * (back || 1) })
      } else {
        // What is left of the line falls into the grass.
        const fall = clamp(gone / 1.1), end = place(up), far = { x: mix(end.x, width * .5, fall), y: mix(end.y, height * 1.05, fall ** 2) }
        line.moveTo(hand.x, hand.y).quadraticCurveTo(mix(hand.x, far.x, .5), mix(hand.y, far.y, .5) + height * .12 * (1 - fall), far.x, far.y)
          .stroke({ width: thick, color: 0x3a3a38, alpha: .75 * (1 - fall) })
      }
      app.render()
    },
    dispose() { texture.destroy(true) },
  }
}
