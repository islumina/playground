import sandUrl from './assets/sand.webp'
import { Assets, Container, Graphics, Sprite, type Application, type Texture } from 'pixi.js'
import { clamp, cover, grain, mix, paint, settle } from '../../src/table/paint'
import type { View } from '../../src/table/Table.svelte'
import { marks, type Bet, type Round } from './rules'

const width = 300, height = 420, edge = 20

function sheet(pen: CanvasRenderingContext2D) {
  pen.beginPath()
  pen.roundRect(4, 4, width - 8, height - 8, 12)
  pen.fillStyle = '#f4ecdb'
  pen.fill()
  pen.save()
  pen.clip()
  for (let i = 0; i < 700; i++) {
    pen.fillStyle = grain(i) > .5 ? '#ffffff50' : '#7a5c3012'
    pen.fillRect(grain(i + .3) * width, grain(i + .6) * height, 2 + grain(i + .1) * 26, 1)
  }
  pen.restore()
}
/** Mark 1 to 13: the number, and the sea risen that far up a measuring staff. */
const front = (mark: number) => paint(width, height, pen => {
  sheet(pen)
  const low = height - edge, high = 128, level = mix(low - 14, high, (mark - 1) / (marks - 1))
  const wave = (y: number, i: number) => {
    pen.beginPath()
    pen.moveTo(edge, low)
    pen.lineTo(edge, y)
    for (let x = edge; x <= width - edge; x += 4) pen.lineTo(x, y + Math.sin(x / 23 + i * 2.1 + mark) * 4 + Math.sin(x / 9 + i) * 1.4)
    pen.lineTo(width - edge, low)
    pen.closePath()
  }
  pen.save()
  pen.beginPath()
  pen.rect(edge, edge, width - edge * 2, height - edge * 2)
  pen.clip()
  const tones = ['#8fb3b5', '#5f92a0', '#3f7489', '#2c5a70']
  tones.forEach((tone, i) => { wave(level + i * i * 11 + i * 9, i); pen.fillStyle = tone; pen.fill() })
  // Brush strokes in the water, and foam along the top.
  for (let i = 0; i < 90; i++) {
    const y = mix(level + 12, low, grain(i + mark * 3)), x = mix(edge, width - edge, grain(i + .4))
    pen.beginPath()
    pen.moveTo(x, y)
    pen.quadraticCurveTo(x + 18, y - 4, x + 30 + grain(i + .2) * 40, y)
    pen.strokeStyle = grain(i + .9) > .45 ? '#ffffff2e' : '#0f33442a'
    pen.lineWidth = 1 + grain(i + .7) * 2.4
    pen.stroke()
  }
  pen.beginPath()
  for (let x = edge; x <= width - edge; x += 4) pen.lineTo(x, level + Math.sin(x / 23 + mark) * 4 + Math.sin(x / 9) * 1.4)
  pen.strokeStyle = '#fbf7ec'
  pen.lineWidth = 4
  pen.stroke()
  pen.restore()
  // The staff on the right edge, one notch for each mark.
  for (let i = 0; i < marks; i++) {
    const y = mix(low - 14, high, i / (marks - 1)), long = i % 3 === 0 ? 24 : 14
    pen.fillStyle = i < mark ? '#f4ecdbd0' : '#6d5638a0'
    pen.fillRect(width - edge - long, y - 1.2, long, 2.4)
  }
  pen.font = '600 104px "Barlow Semi Condensed", sans-serif'
  pen.textBaseline = 'alphabetic'
  pen.fillStyle = '#23404d'
  pen.fillText(String(mark), edge + 8, 108)
})
const back = () => paint(width, height, pen => {
  sheet(pen)
  pen.save()
  pen.beginPath()
  pen.rect(edge, edge, width - edge * 2, height - edge * 2)
  pen.clip()
  pen.fillStyle = '#2f5d70'
  pen.fillRect(0, 0, width, height)
  // Rows of overlapping waves.
  for (let row = 0; row < 13; row++) for (let i = -1; i < 7; i++) {
    const x = i * 52 + (row % 2) * 26 + 10, y = edge + row * 34 + 26
    for (const [r, tone] of [[30, '#24505f'], [23, '#d9cfb8'], [20, '#2f5d70'], [12, '#d9cfb8'], [9, '#2f5d70']] as const) {
      pen.beginPath()
      pen.arc(x, y, r, Math.PI, 0)
      pen.fillStyle = tone
      pen.fill()
    }
  }
  pen.restore()
})

interface Slip { root: Container, face: Sprite, mark: number, from: Place, age: number }
interface Place { x: number, y: number, size: number, turn: number, flip: number }

export async function createView(app: Application): Promise<View<Bet, Round>> {
  // The numbers are painted on the slips, so their font has to be there first.
  const [picture] = await Promise.all([Assets.load<Texture>(sandUrl), document.fonts.load('600 104px "Barlow Semi Condensed"', '0123456789')])
  const sand = new Sprite(picture), table = new Container(), faces = Array.from({ length: marks }, (_, i) => front(i + 1)), plain = back()
  const shade = new Graphics().roundRect(-width / 2 + 9, -height / 2 + 15, width, height, 14).fill({ color: 0x3d2a12, alpha: .26 }).context
  app.stage.addChild(sand, table)

  let w = 1, h = 1, slips: Slip[] = [], lost = false, kept = false
  const deck = make(0)
  function make(mark: number) {
    const root = new Container(), face = new Sprite({ texture: mark ? faces[mark - 1]! : plain, anchor: .5 })
    root.addChild(new Graphics(shade), face)
    table.addChild(root)
    return { root, face }
  }
  /** The newest slip lies large in the middle, the ones before it in a row above. */
  function place(back: number): Place {
    const wide = w > h * 1.15, room = wide ? h * .8 : Math.min(h * .56, w * .92), size = room / height
    const lean = (n: number) => (grain(n) - .5) * .07
    if (!back) return { x: wide ? w * .5 : w * .42, y: wide ? h * .53 : h * .62, size, turn: lean(slips.length), flip: 1 }
    const small = wide ? h * .3 / height : Math.min(h * .2, w * .3) / height, gap = small * width * (wide ? .62 : .56)
    return wide
      ? { x: w * .5 - size * width * .5 - gap * (back - .1) - 14, y: h * .53 + (back % 2 ? -1 : 1) * h * .03, size: small, turn: lean(slips.length - back) * 2, flip: 1 }
      : { x: w * .5 + gap * ((Math.min(slips.length - 1, 6) - 1) / 2 - back + 1), y: h * .17, size: small, turn: lean(slips.length - back) * 2, flip: 1 }
  }
  function pile(): Place {
    const { size, y } = place(0), wide = w > h * 1.15
    return { x: wide ? w * .5 + size * width * 1.12 : w * .42 + size * width * .82, y: y + (wide ? 0 : size * height * .06), size: size * .86, turn: .05, flip: -1 }
  }
  function sync(cards: readonly number[], quick: boolean) {
    if (cards.length < slips.length || cards.some((mark, i) => slips[i] && slips[i].mark !== mark)) {
      for (const { root } of slips) root.destroy({ children: true })
      slips = []
    }
    for (const slip of slips) { slip.from = at(slip, slips.indexOf(slip)); slip.age = quick ? 1 : 0 }
    for (const mark of cards.slice(slips.length)) slips.push({ ...make(mark), mark, from: pile(), age: quick ? 1 : 0 })
  }
  function at(slip: Slip, index: number): Place {
    const to = place(slips.length - 1 - index), t = settle(clamp(slip.age)), { from } = slip
    return { x: mix(from.x, to.x, t), y: mix(from.y, to.y, t), size: mix(from.size, to.size, t), turn: mix(from.turn, to.turn, t), flip: mix(from.flip, to.flip, t) }
  }
  function set({ root, face }: { root: Container, face: Sprite }, { x, y, size, turn, flip }: Place, mark: number) {
    root.position.set(x, y)
    root.rotation = turn
    root.scale.set(size * Math.max(.02, Math.abs(flip)), size)
    face.texture = flip < 0 || !mark ? plain : faces[mark - 1]!
  }
  return {
    layout(width, height) {
      w = width
      h = height
      app.renderer.resize(w, h)
      cover(sand, w, h)
    },
    show({ last, phase }, cue) {
      lost = last?.end === 'missed'
      kept = last?.end === 'kept' && phase !== 'playing'
      sync(cue === 'refill' ? [] : last?.cards ?? [], false)
    },
    advance(ms) {
      let still = true
      for (const slip of slips) if (slip.age < 1) { slip.age += ms / 420; still = false }
      return still
    },
    finish() { for (const slip of slips) slip.age = 1 },
    draw() {
      set(deck, { ...pile(), flip: 1 }, 0)
      slips.forEach((slip, i) => {
        const back = slips.length - 1 - i, to = place(back)
        set(slip, at(slip, i), slip.mark)
        // Older slips that have no room any more are put away.
        slip.root.visible = back < 7 && to.x > to.size * width / 2
        slip.face.tint = !back && lost && slip.age >= 1 ? 0xd9d0c4 : back && !kept ? 0xe2dccf : 0xffffff
      })
      app.render()
    },
    dispose() {
      for (const texture of [...faces, plain]) texture.destroy(true)
      shade.destroy()
    },
  }
}
