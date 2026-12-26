import wallUrl from './assets/wall.webp'
import woodUrl from './assets/wood.webp'
import { Assets, Container, Graphics, Sprite, type Application, type Texture } from 'pixi.js'
import { clamp, cover, grain, mix, paint } from '../../src/table/paint'
import type { View } from '../../src/table/Table.svelte'
import { fields, rim, type Bet, type Round } from './rules'
import { colours, inks, signs } from './signs'
import { centre, ease, field, goal, seconds, under } from './turn'

const radius = 700, face = 620, hub = 150

/** The wheel, painted once around its own middle. */
const disc = (wood: CanvasImageSource) => paint(radius * 2, radius * 2, pen => {
  pen.translate(radius, radius)
  const ring = (r: number) => { pen.beginPath(); pen.arc(0, 0, r, 0, Math.PI * 2) }
  const board = (dark: string) => {
    pen.save()
    pen.clip()
    pen.drawImage(wood, -radius, -radius, radius * 2, radius * 2)
    pen.fillStyle = dark
    pen.fillRect(-radius, -radius, radius * 2, radius * 2)
    pen.restore()
  }
  ring(radius - 2)
  board('#3a200c8c')
  for (let i = 0; i < fields; i++) {
    pen.save()
    pen.rotate(centre(i))
    pen.beginPath()
    pen.moveTo(0, 0)
    pen.arc(0, 0, face, -Math.PI / 2 - field / 2, -Math.PI / 2 + field / 2)
    pen.closePath()
    pen.fillStyle = colours[rim[i]!]!
    pen.fill()
    pen.restore()
  }
  // Grain of the boards under the paint, and brush marks around the middle.
  pen.save()
  ring(face)
  pen.clip()
  pen.globalCompositeOperation = 'multiply'
  pen.globalAlpha = .28
  pen.drawImage(wood, -radius, -radius, radius * 2, radius * 2)
  pen.restore()
  for (let i = 0; i < 1500; i++) {
    const a = grain(i) * Math.PI * 2, r = mix(hub, face, grain(i + .5) ** .6)
    pen.beginPath()
    pen.arc(0, 0, r, a, a + grain(i + .2) * .05)
    pen.strokeStyle = grain(i + .8) > .5 ? '#ffffff1f' : '#2a180814'
    pen.lineWidth = 1 + grain(i + .4) * 2
    pen.stroke()
  }
  for (let i = 0; i < fields; i++) {
    pen.save()
    pen.rotate(centre(i))
    pen.save()
    pen.rotate(field / 2)
    pen.fillStyle = '#3b2513'
    pen.fillRect(-1.6, -face, 3.2, face - hub)
    // A brass pin on every line.
    pen.beginPath()
    pen.arc(0, -(face + radius) / 2, 11, 0, Math.PI * 2)
    pen.fillStyle = '#2b190b'
    pen.fill()
    pen.beginPath()
    pen.arc(-1, -(face + radius) / 2 - 2, 9, 0, Math.PI * 2)
    pen.fillStyle = '#c59a4c'
    pen.fill()
    pen.beginPath()
    pen.arc(-3, -(face + radius) / 2 - 5, 3, 0, Math.PI * 2)
    pen.fillStyle = '#f3dca2'
    pen.fill()
    pen.restore()
    const sign = signs[rim[i]!]!, shape = new Path2D(sign.path)
    pen.translate(0, -face + 66)
    pen.scale(.84, .84)
    pen.strokeStyle = pen.fillStyle = inks[rim[i]!]!
    pen.lineWidth = 7
    pen.lineCap = pen.lineJoin = 'round'
    if (sign.fill) pen.fill(shape)
    else pen.stroke(shape)
    pen.restore()
  }
  pen.strokeStyle = '#2b190bb0'
  pen.lineWidth = 5
  ring(face)
  pen.stroke()
  ring(radius - 4)
  pen.stroke()
  ring(hub)
  board('#3a200c70')
  pen.stroke()
  ring(34)
  pen.fillStyle = '#2b190b'
  pen.fill()
  ring(29)
  pen.fillStyle = '#b98d42'
  pen.fill()
})

export async function createView(app: Application, play: (name: 'tick') => void): Promise<View<Bet, Round>> {
  const [wallPicture, wood] = await Promise.all([Assets.load<Texture>(wallUrl), Assets.load<Texture>(woodUrl)])
  const wall = new Sprite(wallPicture), stand = new Container(), shade = new Graphics(), texture = disc(wood.source.resource as CanvasImageSource)
  const wheel = new Sprite({ texture, anchor: .5 }), glow = new Graphics(), flap = new Graphics()
  // Everything round shares one middle: the container stands there and its children stay at 0, 0.
  stand.addChild(shade, wheel, glow, flap)
  app.stage.addChild(wall, stand)
  for (let i = 0; i < 5; i++) shade.circle(26 + i * 5, 34 + i * 7, radius + 14 - i * 5).fill({ color: 0x4a3218, alpha: .1 })
  flap.position.set(0, -radius - 30)
  flap.scale.set(1.35)
  flap.poly([-25, -22, 25, -22, 7, 74, 0, 82, -7, 74]).fill(0x5c1f16).poly([-25, -22, 0, -22, 0, 82, -7, 74]).fill(0x8d3023)
    .circle(0, -4, 11).fill(0x2b190b).circle(-1, -5, 8).fill(0xc59a4c)

  let from = 0, to = 0, turn = 0, clock = Infinity, picked = 0, result: Round | null = null, won = false, bend = 0
  const spinning = () => clock < seconds
  return {
    layout(w, h) {
      app.renderer.resize(w, h)
      cover(wall, w, h, .5, .4)
      const scale = Math.min((w - 20) / 2 / (radius + 16), (h - 16) / (radius * 2 + 90))
      stand.scale.set(scale)
      stand.position.set(w / 2, h / 2 + 30 * scale)
    },
    choose({ pick }) {
      if (pick !== picked && !spinning()) result = null
      picked = pick
    },
    show({ last }, cue) {
      if (cue === 'play' && last) {
        from = turn % (Math.PI * 2)
        to = goal(from, last.stop, grain(last.stop * 7 + from) * 2 - 1)
        clock = 0
      } else if (last?.landed) { clock = Math.max(clock, seconds); turn = to }
      result = last
      won = !!last?.landed && rim[last.stop] === last.pick
      if (cue === 'refill') result = null
    },
    advance(ms) {
      if (spinning()) {
        clock += ms / 1000
        const before = under(turn - field / 2)
        turn = mix(from, to, ease(clock / seconds))
        if (under(turn - field / 2) !== before) { bend = 1; play('tick') }
      } else clock += ms / 1000
      bend *= 1 - clamp(ms / 70)
      return !spinning() && bend < .02 && clock > seconds + .6
    },
    finish() { clock = seconds + 1; bend = 0; if (result) turn = to },
    draw() {
      wheel.rotation = turn
      flap.rotation = -bend * .34
      glow.clear()
      if (!spinning() && result?.landed) {
        // The field that won keeps its colour, the rest steps back.
        const show = clamp((clock - seconds) * 4) || 1, a = -Math.PI / 2 + turn + centre(result.stop)
        if (won) glow.arc(0, 0, face, a + field / 2, a - field / 2 + Math.PI * 2).arc(0, 0, hub, a - field / 2 + Math.PI * 2, a + field / 2, true).closePath().fill({ color: 0x1d1006, alpha: .42 * show })
        glow.moveTo(Math.cos(a - field / 2) * hub, Math.sin(a - field / 2) * hub).arc(0, 0, face, a - field / 2, a + field / 2).lineTo(Math.cos(a + field / 2) * hub, Math.sin(a + field / 2) * hub).closePath()
          .stroke({ width: 9, color: won ? 0x8d3023 : 0x2b190b, alpha: show, join: 'round' })
      } else if (!spinning()) {
        // Before the first spin: quiet everything that was not chosen.
        for (let i = 0; i < fields; i++) if (rim[i] !== picked) {
          const a = -Math.PI / 2 + turn + centre(i)
          glow.moveTo(Math.cos(a - field / 2) * hub, Math.sin(a - field / 2) * hub).arc(0, 0, face, a - field / 2, a + field / 2).lineTo(Math.cos(a + field / 2) * hub, Math.sin(a + field / 2) * hub).closePath().fill({ color: 0x3a2814, alpha: .22 })
        }
      }
      app.render()
    },
    dispose() { texture.destroy(true) },
  }
}
