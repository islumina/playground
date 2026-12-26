import { createPixiSpriteAnimator } from 'aispritejs/pixi'
import { Container, Graphics, Sprite } from 'pixi.js'
import { createRng } from '../../core/noise.ts'
import { ease } from '../../view/clock.ts'
import { softLight } from '../../view/paint.ts'
import { project, type Sway, type Theme } from '../../view/theme.ts'

const art = import.meta.glob<string>('./art/*.webp', { eager: true, query: '?url', import: 'default' })
const url = (name: string) => art[`./art/${name}.webp`]!

const width = 1000
const floor = 800
const distance = 1700
const step = 285
const eye = (sway: Sway) => ({ x: width / 2 + sway.x * 150, y: -560 + sway.y * 90 })
const ground = (column: number, row: number, lift: number, sway: Sway) => {
  const { x, y } = eye(sway)
  return project(118 + column * 191, floor - lift, 30 + (2 - row) * step, x, y, distance)
}

/** Cut-out pictures stand in the snow and travel from the woods towards the viewer. The fox crosses their path. */
export const theme: Theme = {
  name: { zh: '雪狐', en: 'Snow Fox' },
  ink: '#ffffff', accent: '#d8672c', onAccent: '#fff7ee', background: 0x8fa3b5, spark: 0xffffff,
  backdrop: url('back'), focus: { x: .48, y: .6 },
  board: { width, height: 850 }, horizon: .2, spread: 1.35,
  symbols: ['cone', 'acorn', 'rowan', 'mushroom', 'feather', 'hare', 'owl', 'stag', 'fox-sit'].map(url),
  extras: { sit: url('fox-sit'), walk: url('fox-walk') },
  token: { size: 186, scale: [.86, .74, .92, .92, 1, 1, 1, 1.06, 1], anchorY: .97, shadow: .26 },
  motion: 'reel',
  place(column, row, lift, sway) {
    const at = ground(column, row, lift, sway)
    return { ...at, alpha: Math.max(0, Math.min(1, (row + .75) * 2.2, (2.7 - row) * 2.2)) }
  },
  scenery(layers) {
    const lanes = new Graphics()
    layers.back.addChild(lanes)
    const moon = new Sprite(softLight('rgba(190,220,255,.8)', 'rgba(140,180,255,0)'))
    moon.anchor.set(.5)
    moon.blendMode = 'add'
    moon.position.set(width / 2, 420)
    moon.width = 2200
    moon.height = 1500
    layers.back.addChild(moon)
    const rng = createRng(31)
    const dot = softLight('rgba(255,255,255,.95)', 'rgba(255,255,255,0)')
    const flakes = Array.from({ length: 46 }, () => {
      const view = new Sprite(dot)
      const near = .3 + rng.next() * .7
      view.anchor.set(.5)
      view.scale.set(.022 + near * .035)
      view.position.set(rng.next() * 1500 - 250, rng.next() * 1500 - 500)
      view.alpha = .5 + near * .4
      layers.over.addChild(view)
      return { view, near, phase: rng.next() * 6 }
    })
    let level = 0
    let time = 0
    return {
      update(ms, sway) {
        time += ms
        lanes.clear()
        for (let column = 0; column < 5; column++) {
          // A trodden lane per reel, a little darker than the snow around it.
          const corners = [[-.42, -.62], [.42, -.62], [.42, 2.38], [-.42, 2.38]].map(([x, row]) => ground(column + x!, row!, 0, sway))
          lanes.poly(corners.flatMap(p => [p.x, p.y])).fill({ color: 0x5d7590, alpha: .2 })
        }
        for (const { view, near, phase } of flakes) {
          view.y += ms * (.025 + near * .05)
          view.x += Math.sin(time / 1400 + phase) * .25 - sway.x * near * .3
          if (view.y > 1050) view.y = -500
        }
        moon.alpha = level * .3
      },
      mood(value) { level = value },
    }
  },
  walker(layers, extras, clock, math) {
    interface Fox { view: Container, picture: Sprite, animator: ReturnType<typeof createPixiSpriteAnimator>, column: number, lift: number, fade: number, leaving: boolean }
    const foxes: Fox[] = []
    const size = 300
    const textures = { sit: extras.sit!, walk: extras.walk! }
    const row = 1.35
    function add(column: number) {
      const view = new Container()
      const picture = new Sprite(textures.sit)
      picture.anchor.set(.5, .97)
      view.addChild(new Graphics().ellipse(0, 0, size * .32, size * .07).fill({ color: 0x1a2636, alpha: .3 }), picture)
      const animator = createPixiSpriteAnimator(picture, {
        inputs: { moving: { type: 'boolean', default: false } },
        initial: 'sit',
        states: { sit: { animation: 'sit', loop: true }, walk: { animation: 'walk', loop: true } },
        transitions: [
          { from: 'sit', to: 'walk', when: [{ input: 'moving', op: 'Equals', value: true }] },
          { from: 'walk', to: 'sit', when: [{ input: 'moving', op: 'Equals', value: false }] },
        ],
        animations: { sit: ['sit'], walk: ['walk'] },
      }, textures)
      const fox = { view, picture, animator, column, lift: 0, fade: 0, leaving: false }
      layers.tokens.addChild(view)
      foxes.push(fox)
      return fox
    }
    function remove(fox: Fox) {
      foxes.splice(foxes.indexOf(fox), 1)
      fox.animator.dispose()
      fox.view.destroy({ children: true })
    }
    async function walk(fox: Fox, to: number) {
      const from = fox.column
      fox.leaving = to < 0
      fox.animator.setInput('moving', true)
      await clock.tween(720, t => {
        fox.column = from + (to - from) * t
        fox.lift = Math.abs(Math.sin(t * Math.PI * 2)) * 26
        if (to < 0) fox.fade = 1 - t
      }, ease.both)
      fox.lift = 0
      fox.animator.setInput('moving', false)
      if (to < 0) remove(fox)
    }
    return {
      async go(_columns, landed) {
        if (landed.length) {
          await Promise.all(landed.map(column => {
            const fox = add(column)
            return clock.tween(420, t => { fox.fade = Math.min(1, t * 2); fox.lift = 90 * Math.sin(t * Math.PI) }, ease.out)
          }))
          return
        }
        await Promise.all(foxes.filter(fox => !fox.leaving).map(fox => walk(fox, fox.column - 1)))
      },
      leave() { for (const fox of foxes) if (!fox.leaving) void walk(fox, -1) },
      update(sway) {
        for (const fox of foxes) {
          fox.animator.update(1000 / 120)
          fox.picture.scale.set(size / Math.max(fox.picture.texture.width, fox.picture.texture.height))
          const at = ground(fox.column, row, fox.lift, sway)
          fox.view.position.set(at.x, at.y)
          fox.view.scale.set(at.scale)
          fox.view.zIndex = at.scale * 1000 + math.columns
          fox.view.alpha = fox.fade
        }
      },
    }
  },
  sounds: {
    start: [{ frequency: 900, glide: 500, duration: .2, noise: 1, gain: .025, attack: .05, release: .14 }],
    stop: [{ frequency: 150, glide: 100, duration: .08, gain: .16, release: .07 }, { frequency: 500, duration: .05, noise: 1, gain: .04, release: .05 }],
    small: [{ frequency: 494, duration: .4, gain: .09, release: .36, harmonics: [1, 0, .15] }],
    win: [494, 587, 740].flatMap((f, i) => [{ frequency: f, start: i * .12, duration: .7, gain: .11, release: .62, harmonics: [1, 0, .18] }]),
    big: [370, 494, 587, 740, 988].flatMap((f, i) => [{ frequency: f, start: i * .14, duration: 1.1, gain: .11, release: .95, harmonics: [1, 0, .18] }]),
    feature: [{ frequency: 370, glide: 380, duration: 1, gain: .11, attack: .1, release: .7, harmonics: [1, .3, .1] }, { frequency: 740, start: .3, duration: 1, gain: .07, attack: .1, release: .8 }],
    land: [{ frequency: 150, glide: 100, duration: .1, gain: .15, release: .09 }],
    miss: [{ frequency: 200, glide: 120, duration: .15, gain: .08, release: .14 }],
    tally: [{ frequency: 740, duration: .12, gain: .1, release: .11 }],
  },
}
