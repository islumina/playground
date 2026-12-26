import { Graphics, PerspectiveMesh, Sprite, type Texture } from 'pixi.js'
import { grain, softLight } from '../../view/paint.ts'
import { project, type Sway, type Theme } from '../../view/theme.ts'

const art = import.meta.glob<string>('./art/*.webp', { eager: true, query: '?url', import: 'default' })
const url = (name: string) => art[`./art/${name}.webp`]!

const width = 1000
const floor = 800
const distance = 2600
const pitch = 162
const step = 186
const depth = 5 * step + 60
const wall = 74
const eye = (sway: Sway) => ({ x: width / 2 + sway.x * 170, y: -1750 + sway.y * 140 })

/** Fruit drops into a shallow wooden crate that lies on the grass and is seen from above. */
export const theme: Theme = {
  name: { zh: '果園', en: 'Orchard' },
  ink: '#fffaf0', accent: '#c8452f', onAccent: '#fff6ea', background: 0x6f8257, spark: 0xfff2c4,
  backdrop: url('back'), focus: { x: .5, y: .5 },
  board: { width, height: 860 }, horizon: .25, spread: 1.3,
  symbols: ['cherry', 'plum', 'lemon', 'pear', 'apple', 'fig', 'peach', 'blossom'].map(url),
  token: { size: 156, scale: [1.12, .94, .96, 1.18, 1.05, 1, .94, 1.3], anchorY: .93, shadow: .34 },
  motion: 'drop',
  place(column, row, lift, sway) {
    const { x, y } = eye(sway)
    const at = project(95 + column * pitch, floor - lift, 70 + (4 - row) * step, x, y, distance)
    return { ...at, alpha: 1 }
  },
  scenery(layers) {
    const board = grain(512, 96, [188, 148, 102], 9, 21, 46)
    const side = grain(512, 64, [164, 122, 80], 9, 22, 46)
    const mesh = (texture: Texture) => new PerspectiveMesh({ texture, verticesX: 10, verticesY: 4, x0: 0, y0: 0, x1: 1, y1: 0, x2: 1, y2: 1, x3: 0, y3: 1 })
    const shadow = new Graphics()
    layers.back.addChild(shadow)
    const slats = Array.from({ length: 6 }, () => mesh(board))
    const [back, left, right, front] = [mesh(side), mesh(side), mesh(side), mesh(side)]
    const inner = new Graphics()
    layers.back.addChild(...slats, back, left, right, inner)
    layers.over.addChild(front)
    const sun = new Sprite(softLight('rgba(255,236,170,.9)', 'rgba(255,220,130,0)'))
    sun.anchor.set(.5)
    sun.blendMode = 'add'
    sun.position.set(width / 2, 380)
    sun.width = 2400
    sun.height = 1700
    layers.back.addChild(sun)
    let level = 0
    return {
      update(_ms, sway) {
        const { x, y } = eye(sway)
        const at = (px: number, py: number, z: number) => project(px, py, z, x, y, distance)
        const face = (target: PerspectiveMesh, corners: readonly (readonly [number, number, number])[]) => {
          const [a, b, c, d] = corners.map(([px, py, z]) => at(px, py, z)) as [Point, Point, Point, Point]
          target.setCorners(a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y)
        }
        slats.forEach((slat, i) => {
          const near = i * depth / 6 + 4, far = (i + 1) * depth / 6 - 4
          face(slat, [[0, floor, far], [width, floor, far], [width, floor, near], [0, floor, near]])
          slat.tint = i % 2 ? 0xf4eadd : 0xffffff
        })
        const rim = floor - wall
        face(back, [[0, rim, depth], [width, rim, depth], [width, floor, depth], [0, floor, depth]])
        face(left, [[0, rim, depth], [0, rim, 0], [0, floor, 0], [0, floor, depth]])
        face(right, [[width, rim, 0], [width, rim, depth], [width, floor, depth], [width, floor, 0]])
        face(front, [[-10, rim + 22, 0], [width + 10, rim + 22, 0], [width + 10, floor + 26, 0], [-10, floor + 26, 0]])
        back.tint = 0xc9b8a4
        left.tint = right.tint = 0xe2d3bf
        // Dark gaps under the slats, and the soft edge where the walls meet the floor.
        const c = [at(0, floor, depth), at(width, floor, depth), at(width, floor, 0), at(0, floor, 0)] as const
        shadow.clear().poly(c.flatMap(p => [p.x, p.y])).fill(0x4a3220)
        shadow.ellipse(width / 2, floor + 40, width * .56, 46).fill({ color: 0x1c2410, alpha: .4 })
        const d = [at(26, floor, depth - 30), at(width - 26, floor, depth - 30), at(width - 26, floor, 0), at(26, floor, 0)] as const
        inner.clear().poly([c[0], c[1], d[1], d[0]].flatMap(p => [p.x, p.y])).fill({ color: 0x2a1a0c, alpha: .3 })
          .poly([c[0], d[0], d[3], c[3]].flatMap(p => [p.x, p.y])).fill({ color: 0x2a1a0c, alpha: .22 })
          .poly([c[1], d[1], d[2], c[2]].flatMap(p => [p.x, p.y])).fill({ color: 0x2a1a0c, alpha: .22 })
        sun.alpha = level * .5
      },
      mood(value) { level = value },
    }
  },
  sounds: {
    start: [{ frequency: 240, glide: 130, duration: .14, noise: .7, gain: .04, release: .12 }],
    stop: [{ frequency: 200, duration: .05, gain: .05, release: .04 }],
    small: [{ frequency: 587, duration: .22, gain: .1, release: .2, harmonics: [1, .2] }],
    win: [587, 740, 880].flatMap((f, i) => [{ frequency: f, start: i * .09, duration: .42, gain: .13, release: .38, harmonics: [1, .25, .08] }]),
    big: [440, 587, 740, 880, 1175].flatMap((f, i) => [{ frequency: f, start: i * .11, duration: .8, gain: .13, release: .7, harmonics: [1, .25, .08] }]),
    feature: [440, 554, 659, 880].flatMap((f, i) => [{ frequency: f, start: i * .16, duration: 1, gain: .1, attack: .04, release: .8, harmonics: [1, .3, .1] }]),
    land: [{ frequency: 210, glide: 110, duration: .09, gain: .2, release: .08, harmonics: [1, .3] }, { frequency: 900, duration: .02, noise: 1, gain: .03, release: .02 }],
    miss: [{ frequency: 200, glide: 120, duration: .15, gain: .08, release: .14 }],
    tally: [{ frequency: 880, duration: .12, gain: .1, release: .11 }],
  },
}
type Point = ReturnType<typeof project>
