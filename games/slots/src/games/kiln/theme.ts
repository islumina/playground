import { Container, Graphics, PerspectiveMesh, Sprite } from 'pixi.js'
import { createRng } from '../../core/noise.ts'
import { grain, softLight } from '../../view/paint.ts'
import { project, type Sway, type Theme } from '../../view/theme.ts'

const art = import.meta.glob<string>('./art/*.webp', { eager: true, query: '?url', import: 'default' })
const url = (name: string) => art[`./art/${name}.webp`]!

const width = 1000
const shelves = [262, 512, 762]
const distance = 1100
const deep = 210
const stand = 95
const lip = 26
const eye = (sway: Sway) => ({ x: width / 2 + sway.x * 90, y: 400 + sway.y * 60 })

/** Pots stand on three stone shelves inside the kiln. The camera looks straight in, so the shelves show their undersides above the eye and their tops below it. */
export const theme: Theme = {
  name: { zh: '柴窯', en: 'Wood Kiln' },
  ink: '#f6e7cf', accent: '#d9722e', onAccent: '#1d0f08', background: 0x140b07, spark: 0xffa64d,
  backdrop: url('back'), focus: { x: .52, y: .47 },
  board: { width, height: 960 }, horizon: .5, spread: 1.25,
  window: { x: -20, y: 20, width: 1040, height: 770 },
  symbols: ['cup', 'plate', 'bowl', 'bottle', 'teapot', 'jar', 'vase', 'kintsugi', 'ember'].map(url),
  token: { size: 196, scale: [.76, .94, .98, 1, 1, .94, 1, .86, .92], anchorY: 1, shadow: .5 },
  motion: 'reel',
  place(column, row, lift, sway) {
    const { x, y } = eye(sway)
    const at = project(100 + column * 200, shelves[0]! + row * 250 - lift, stand, x, y, distance)
    return { ...at, alpha: 1 }
  },
  scenery(layers) {
    const stone = grain(512, 128, [104, 78, 58], 2, 3)
    const edge = grain(512, 32, [142, 108, 80], 5, 4, 40)
    const wood = grain(256, 48, [96, 62, 40], 12, 5, 60)
    const light = softLight()
    const slabs = shelves.map(() => {
      const mesh = new PerspectiveMesh({ texture: stone, verticesX: 12, verticesY: 6, x0: 0, y0: 0, x1: 1, y1: 0, x2: 1, y2: 1, x3: 0, y3: 1 })
      const front = new Sprite(edge)
      const heat = new Sprite(light)
      heat.anchor.set(.5)
      heat.blendMode = 'add'
      heat.alpha = 0
      layers.back.addChild(mesh)
      layers.over.addChild(front)
      layers.under.addChild(heat)
      return { mesh, front, heat }
    })
    const posts = new Graphics()
    layers.back.addChildAt(posts, 0)
    const fire = new Sprite(light)
    fire.anchor.set(.5)
    fire.blendMode = 'add'
    layers.back.addChildAt(fire, 0)
    const hearth = new Container()
    hearth.position.set(width / 2, 885)
    hearth.scale.set(1.45)
    const logs = [-150, 0, 150].map((x, i) => {
      const log = new Container()
      const flame = new Sprite(light)
      flame.anchor.set(.5, .62)
      flame.blendMode = 'add'
      flame.width = 210
      flame.height = 150
      const bark = new Sprite(wood)
      bark.anchor.set(.5)
      bark.width = 128
      bark.height = 30
      const ends = new Graphics().ellipse(-64, 0, 8, 15).fill(0x4a2d1b).ellipse(64, 0, 8, 15).fill(0xb98a5d).ellipse(64, 0, 4.5, 9).stroke({ color: 0x8a5f3b, width: 1.5 })
      log.addChild(bark, ends, flame)
      log.x = x
      log.rotation = [-.05, .04, -.02][i]!
      hearth.addChild(log)
      return { log, flame }
    })
    hearth.alpha = 0
    layers.over.addChild(hearth)
    const rng = createRng(12)
    let level = 0
    let left = -1
    let flicker = 0
    const lit = shelves.map(() => false)
    return {
      update(ms, sway) {
        const { x, y } = eye(sway)
        flicker += (rng.next() - .5 - flicker * .2) * Math.min(1, ms / 60)
        posts.clear()
        slabs.forEach(({ mesh, front, heat }, i) => {
          const top = shelves[i]!
          const near = [project(-14, top, 0, x, y, distance), project(width + 14, top, 0, x, y, distance)] as const
          const far = [project(-14, top, deep, x, y, distance), project(width + 14, top, deep, x, y, distance)] as const
          // Seen from below, the visible face is the underside, one lip lower.
          const under = top + lip < y ? lip : 0
          mesh.setCorners(far[0].x, far[0].y + under, far[1].x, far[1].y + under, near[1].x, near[1].y + under, near[0].x, near[0].y + under)
          mesh.tint = under ? 0x5a4a40 : 0xffffff
          front.position.set(near[0].x, near[0].y)
          front.width = near[1].x - near[0].x
          front.height = lip
          heat.position.set(width / 2, top - 90)
          heat.width = 1500
          heat.height = 330
          heat.alpha += ((lit[i] ? .55 : 0) - heat.alpha) * Math.min(1, ms / 200)
          const next = shelves[i + 1]
          if (next !== undefined) for (const side of [-6, width + 6]) {
            const a = project(side, top + lip, 60, x, y, distance)
            const b = project(side, next, 60, x, y, distance)
            posts.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ color: 0x6d4d38, width: 30 }).moveTo(a.x + 6, a.y).lineTo(b.x + 6, b.y).stroke({ color: 0x8b6549, width: 8 })
          }
        })
        fire.position.set(width / 2, 860)
        fire.width = 2200
        fire.height = 1000 + 420 * level
        fire.alpha = .34 + .36 * level + flicker * .1
        hearth.alpha = level
        logs.forEach(({ log, flame }, i) => {
          const burning = i < left
          flame.alpha += ((burning ? .95 + flicker * .5 : 0) - flame.alpha) * Math.min(1, ms / 120)
          log.alpha = burning || left < 0 ? 1 : .35
        })
      },
      mood(value) { level = value },
      count(value) { left = value },
      row(row, on) { lit[row] = on },
    }
  },
  sounds: {
    start: [{ frequency: 160, duration: .12, noise: .5, gain: .05, release: .1 }],
    stop: [{ frequency: 520, glide: 505, duration: .09, gain: .09, release: .08, harmonics: [1, 0, .3] }, { frequency: 1390, duration: .05, gain: .04, release: .05 }],
    small: [{ frequency: 660, duration: .3, gain: .09, release: .28 }, { frequency: 1782, duration: .16, gain: .03, release: .15 }],
    win: [523, 659, 784].flatMap((f, i) => [{ frequency: f, start: i * .11, duration: .5, gain: .13, release: .46 }, { frequency: f * 2.7, start: i * .11, duration: .2, gain: .035, release: .19 }]),
    big: [392, 523, 659, 784, 1047].flatMap((f, i) => [{ frequency: f, start: i * .13, duration: .9, gain: .13, release: .8 }, { frequency: f * 2.7, start: i * .13, duration: .3, gain: .03, release: .28 }]),
    feature: [{ frequency: 70, glide: 120, duration: 1.1, noise: .55, gain: .2, attack: .35, release: .6 }, { frequency: 262, start: .35, duration: .9, gain: .1, attack: .1, release: .7, harmonics: [1, .4, .2] }],
    land: [{ frequency: 180, glide: 120, duration: .16, gain: .3, release: .14 }, { frequency: 940, duration: .22, gain: .08, release: .2 }],
    miss: [{ frequency: 300, glide: 90, duration: .22, noise: .8, gain: .05, release: .2 }],
    tally: [{ frequency: 784, duration: .16, gain: .11, release: .15 }, { frequency: 2116, duration: .08, gain: .03, release: .07 }],
  },
}
