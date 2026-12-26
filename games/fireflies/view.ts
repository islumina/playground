import waterUrl from './assets/water.webp'
import { Assets, Container, Graphics, Sprite, type Application, type Texture } from 'pixi.js'
import { clamp, cover, grain, mix, paint, settle } from '../../src/table/paint'
import type { View } from '../../src/table/Table.svelte'
import { grid, type Spot } from './grid'
import { flies, pads, type Bet, type Round } from './rules'

const box = 256

/** One lily leaf from above, notch to the right. Every kind has its own veins and stains. */
const leaf = (kind: number) => paint(box, box, pen => {
  pen.translate(box / 2, box / 2)
  const r = 116, notch = .16 + kind * .04, edge = new Path2D()
  edge.moveTo(8, 0)
  for (let i = 0; i <= 80; i++) {
    const a = mix(notch, Math.PI * 2 - notch, i / 80), wave = r - 3 + Math.sin(a * 5 + kind * 2) * 2.4 + Math.sin(a * 11 + kind) * 1.2
    edge.lineTo(Math.cos(a) * wave, Math.sin(a) * wave)
  }
  edge.closePath()
  pen.save()
  pen.fillStyle = '#2c4a37'
  pen.fill(edge)
  pen.clip(edge)
  // Washes from the rim to the middle, then veins.
  for (const [part, tone] of [[.93, '#365a41'], [.8, '#3e664a'], [.62, '#456f50'], [.4, '#4d7857']] as const) {
    pen.beginPath()
    pen.ellipse(-4 + kind * 3, 3 - kind * 2, r * part, r * part * .97, kind, 0, Math.PI * 2)
    pen.fillStyle = tone
    pen.fill()
  }
  for (let i = 0; i < 900; i++) {
    const a = grain(i + kind * 31) * Math.PI * 2, d = grain(i + .4 + kind) ** .55 * r
    pen.beginPath()
    pen.moveTo(Math.cos(a) * d, Math.sin(a) * d)
    pen.lineTo(Math.cos(a) * (d + 9), Math.sin(a) * (d + 9))
    pen.strokeStyle = grain(i + .7) > .5 ? '#7da07a30' : '#16302338'
    pen.lineWidth = 1 + grain(i + .2) * 2.4
    pen.stroke()
  }
  pen.lineCap = 'round'
  for (let i = 0; i < 15; i++) {
    const a = mix(notch + .1, Math.PI * 2 - notch - .1, i / 14) + (grain(i + kind * 9) - .5) * .1, end = r * (.88 + grain(i) * .06), fork = .1 + grain(i + 5) * .06
    const mid = { x: Math.cos(a) * r * .55, y: Math.sin(a) * r * .55 }
    pen.beginPath()
    pen.moveTo(6 * Math.cos(a), 6 * Math.sin(a))
    pen.lineTo(mid.x, mid.y)
    pen.lineTo(Math.cos(a - fork) * end, Math.sin(a - fork) * end)
    pen.moveTo(mid.x, mid.y)
    pen.lineTo(Math.cos(a + fork) * end, Math.sin(a + fork) * end)
    pen.strokeStyle = '#8aad8270'
    pen.lineWidth = 2
    pen.stroke()
  }
  pen.restore()
  pen.strokeStyle = '#7f9d6d90'
  pen.lineWidth = 2.5
  pen.stroke(edge)
})
/** An open white water lily from above. It marks a chosen leaf. */
const flower = () => paint(box, box, pen => {
  pen.translate(box / 2, box / 2)
  for (const [count, long, wide, tone, line, twist] of [[9, 104, 25, '#d9d5cd', '#a59d95', 0], [8, 82, 22, '#ece8df', '#b5ada3', .3], [6, 56, 17, '#f8f5ec', '#c4bbad', .1]] as const) for (let i = 0; i < count; i++) {
    pen.save()
    pen.rotate(i / count * Math.PI * 2 + twist)
    const petal = new Path2D(`M0 0C${wide} ${-long * .3} ${wide} ${-long * .75} 0 ${-long}C${-wide} ${-long * .75} ${-wide} ${-long * .3} 0 0Z`)
    pen.fillStyle = tone
    pen.fill(petal)
    pen.strokeStyle = line
    pen.lineWidth = 1.6
    pen.stroke(petal)
    pen.beginPath()
    pen.moveTo(0, -long * .3)
    pen.lineTo(0, -long * .8)
    pen.globalAlpha = .4
    pen.stroke()
    pen.restore()
  }
  for (let i = 0; i < 46; i++) {
    const a = grain(i) * Math.PI * 2, d = grain(i + .5) * 22
    pen.beginPath()
    pen.arc(Math.cos(a) * d, Math.sin(a) * d, 3.6, 0, Math.PI * 2)
    pen.fillStyle = i % 3 ? '#e0ac3c' : '#b97d22'
    pen.fill()
  }
})
/** The light a firefly throws on what is around it. */
const light = () => paint(box, box, pen => {
  const fade = pen.createRadialGradient(box / 2, box / 2, 0, box / 2, box / 2, box / 2)
  for (const [at, alpha] of [[0, .95], [.05, .72], [.14, .36], [.32, .15], [.6, .045], [1, 0]] as const) fade.addColorStop(at, `rgba(240,222,120,${alpha})`)
  pen.fillStyle = fade
  pen.fillRect(0, 0, box, box)
})

export async function createView(app: Application, play: (name: 'fly' | 'hit') => void): Promise<View<Bet, Round>> {
  const picture = await Assets.load<Texture>(waterUrl)
  const water = new Sprite({ texture: picture, tint: 0x6f8f98 }), ripples = new Graphics(), shades = new Graphics(), leaves = new Container(), flowers = new Container(), lights = new Container(), bodies = new Graphics()
  const textures = [leaf(0), leaf(1), leaf(2)], lily = flower(), lamp = light()
  const pond = Array.from({ length: pads }, (_, i) => leaves.addChild(new Sprite({ texture: textures[i % 3]!, anchor: .5, rotation: grain(i + 7) * Math.PI * 2 })))
  const blooms = Array.from({ length: pads }, (_, i) => flowers.addChild(new Sprite({ texture: lily, anchor: .5, rotation: grain(i + 3) * Math.PI * 2, visible: false })))
  const lamps = Array.from({ length: flies }, () => lights.addChild(new Sprite({ texture: lamp, anchor: .5, blendMode: 'add' })))
  app.stage.addChild(water, ripples, shades, leaves, flowers, lights, bodies)

  let w = 1, h = 1, spots: Spot[] = [], time = 0, clock = Infinity, picks: number[] = [], lit: number[] = [], open = new Map<number, number>(), heard = 0
  let landed = false
  const each = .2, flight = .9, end = .15 + each * (flies - 1) + flight
  const arrives = (i: number) => .15 + each * i + flight
  /** Where a firefly drifts while nothing is asked of it. */
  function drift(i: number) {
    const a = time * (.16 + grain(i) * .12) + i * 2.4, b = time * (.21 + grain(i + 4) * .1) + i
    return { x: w * (.5 + .46 * Math.sin(a) * Math.cos(b * .4)), y: h * (.5 + .45 * Math.sin(b + 1)) }
  }
  return {
    layout(width, height) {
      w = width
      h = height
      app.renderer.resize(w, h)
      cover(water, w, h)
      spots = grid(w, h).spots
      // Brush strokes on the water, longer than they are high.
      ripples.clear()
      for (let i = 0; i < 260; i++) {
        const x = grain(i) * w, y = grain(i + .37) * h, long = 14 + grain(i + .71) * 60
        ripples.moveTo(x, y).quadraticCurveTo(x + long / 2, y - 3 - grain(i + .2) * 3, x + long, y).stroke({ width: 1 + grain(i + .9) * 1.6, color: i % 3 ? 0x0b2830 : 0x86aaa8, alpha: i % 3 ? .35 : .22, cap: 'round' })
      }
      shades.clear()
      spots.forEach(({ x, y, size }, i) => {
        pond[i]!.position.set(x, y)
        pond[i]!.scale.set(size / 236)
        blooms[i]!.position.set(x, y)
        shades.circle(x + size * .035, y + size * .06, size * .48)
      })
      shades.fill({ color: 0x030d12, alpha: .5 })
    },
    choose(bet) {
      if (landed && clock > end) { lit = []; landed = false }
      picks = bet.picks
      for (const pad of picks) if (!open.has(pad)) open.set(pad, 0)
      for (const pad of open.keys()) if (!picks.includes(pad)) open.delete(pad)
    },
    show({ last }, cue) {
      if (cue === 'play' && last) { lit = last.lit; clock = 0; heard = 0; landed = false }
      if (last?.landed) { landed = true; heard = lit.length; clock = Math.max(clock, end) }
      if (cue === 'refill') { lit = []; landed = false; clock = Infinity }
    },
    advance(ms) {
      time += ms / 1000
      const before = clock
      clock += ms / 1000
      for (const [pad, age] of open) if (age < 1) open.set(pad, Math.min(1, age + ms / 260))
      while (heard < lit.length && clock >= arrives(heard)) play(picks.includes(lit[heard++]!) ? 'hit' : 'fly')
      // The fireflies never rest, so only the end of a flight counts as still.
      return before < end && clock >= end
    },
    finish() { clock = Math.max(clock, end + 1); heard = lit.length; for (const pad of open.keys()) open.set(pad, 1) },
    draw() {
      const reached = new Set(lit.filter((_, i) => clock >= arrives(i)))
      pond.forEach((sprite, i) => { sprite.tint = reached.has(i) ? 0xffffff : landed ? 0x8c9a96 : 0xc4cecb })
      blooms.forEach((bloom, i) => {
        const age = open.get(i)
        bloom.visible = age !== undefined
        if (age === undefined) return
        bloom.scale.set((spots[i]?.size ?? 0) / box * .7 * settle(age))
        bloom.tint = reached.has(i) ? 0xfff0c0 : landed ? 0x7d8785 : 0xe4e8e6
      })
      bodies.clear()
      const room = Math.min(w, h)
      lamps.forEach((lamp, i) => {
        const free = drift(i), pad = lit[i], spot = pad === undefined ? undefined : spots[pad]
        const t = spot ? clamp((clock - arrives(i) + flight) / flight) : 0, s = t * t * (3 - 2 * t)
        const x = spot ? mix(free.x, spot.x, s) + Math.sin(t * Math.PI) * Math.sin(time * 9 + i) * room * .02 : free.x
        const y = spot ? mix(free.y, spot.y, s) - Math.sin(t * Math.PI) * room * .05 : free.y
        const blink = t === 1 ? .92 + Math.sin(time * 3 + i) * .08 : .5 + .35 * Math.max(0, Math.sin(time * 1.6 + i * 1.7))
        const hit = t === 1 && pad !== undefined && picks.includes(pad)
        lamp.position.set(x, y)
        lamp.alpha = blink
        lamp.scale.set((spot && t === 1 ? spot.size * (hit ? 3 : 1.9) : room * .22) / box)
        const k = Math.max(1.5, room / 230)
        bodies.ellipse(x, y - k * .9, k * .8, k * 1.4).fill({ color: 0x15110a, alpha: .9 }).circle(x, y + k * .8, k * .95).fill({ color: 0xfff3b4, alpha: blink })
      })
      app.render()
    },
    dispose() { for (const texture of [...textures, lily, lamp]) texture.destroy(true) },
  }
}
