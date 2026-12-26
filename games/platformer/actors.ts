import { Container, Graphics, Rectangle, Sprite, Texture, type Renderer } from 'pixi.js'
import { parseAtlas } from 'aispritejs/atlas'
import { createPixiSpriteAnimator, type TextureMap } from 'aispritejs/pixi'
import { physics } from './sim'

const poses = ['idle', 'run', 'rise', 'fall', 'dead']
const size = 40
const ink = 0x231938, snow = 0xfff8df, red = 0xff4563
function paint(g: Graphics, enemy: boolean, pose: string, second: boolean) {
  const step = pose === 'run' && second ? 4 : 0
  const y = pose === 'dead' ? 28 : enemy ? 17 : 10 + (second ? 1 : 0)
  const colour = enemy ? red : snow
  const outline = { width: 2, color: ink }
  if (!enemy && pose !== 'dead') {
    const tip = pose === 'rise' ? 34 : pose === 'fall' ? 5 : 23 + step
    g.poly([18,y+14, 2,tip-4, 6,tip, 1,tip+4, 19,y+19]).fill(red).stroke(outline)
    for (const x of [11, 19]) g.roundRect(x,y-7,7,13,3).fill(snow).stroke(outline)
  }
  if (enemy && pose !== 'dead') {
    for (const x of [9, 25]) g.poly([x,y+6,x-2,y-6,x+8,y+4]).fill(ink)
  }
  for (const d of [-1,1]) g.roundRect(16+d*(5+step),31+(pose === 'rise' ? d*2 : 0),9,5,2).fill(ink)
  g.roundRect(8,y,25,34-y,Math.min(10,(34-y)/2)).fill(colour).stroke(outline)
  if (pose === 'dead') {
    for (const x of [16,25]) g.moveTo(x-2,28).lineTo(x+2,32).moveTo(x+2,28).lineTo(x-2,32).stroke(outline)
    return
  }
  g.roundRect(13,y+4,19,10,5).fill(ink)
  for (const x of [19,27]) g.roundRect(x,y+6,3,5,1).fill(enemy ? 0xffd54e : 0x77ffe4)
  if (!enemy) g.roundRect(9,y+15,22,4,2).fill(red)
}

export function sheet(renderer: Pick<Renderer, 'generateTexture'>) {
  const source = new Container()
  const textures: TextureMap = {}
  const frames: Record<string, { frame: { x: number, y: number, w: number, h: number } }> = {}
  for (const [row, kind] of ['hare', 'bug'].entries()) {
    for (const [i, pose] of poses.entries()) for (const j of [0,1]) {
      const x = (2*i+j)*size, y = row*size
      const g = new Graphics()
      g.position.set(x,y)
      source.addChild(g)
      paint(g, row === 1, pose, j === 1)
      frames[kind + pose + j] = { frame: { x,y,w:size,h:size } }
    }
  }
  const texture = renderer.generateTexture({ target: source, frame: new Rectangle(0,0,size*10,size*2), resolution: 2 })
  source.destroy({ children: true })
  for (const [key, { frame }] of Object.entries(frames)) {
    textures[key] = new Texture({ source: texture.source, frame: new Rectangle(frame.x,frame.y,size,size), label: key })
  }
  return {
    actor(kind: 'hare' | 'bug') {
      const animations = Object.fromEntries(poses.map(p => [p, [kind+p+0,kind+p+1]]))
      const states = Object.fromEntries(poses.map(animation => [animation, { animation, loop: true }]))
      const graph = parseAtlas({ frames, animations }, {
        initial: 'idle', defaultFrameDuration: 110, states,
        inputs: { grounded: { type: 'boolean' }, vx: { type: 'number' }, vy: { type: 'number' }, dead: { type: 'boolean' } },
        transitions: poses.flatMap(from => poses.filter(to => to !== from).map(to => ({
          from, to, when: conditions(to),
        }))),
      })
      const sprite = new Sprite()
      sprite.anchor.set(.5,.9)
      const anim = createPixiSpriteAnimator(sprite, graph, textures, { applyAnchor: false })
      return {
        anim, sprite,
        sync(s: { grounded: boolean, vx: number, vy: number, dead: boolean }) {
          anim.setInput('dead', s.dead)
          anim.setInput('grounded', s.grounded)
          anim.setInput('vx', s.vx)
          anim.setInput('vy', s.vy)
          anim.update(1000 / physics.hz)
        },
      }
    },
    dispose() {
      for (const t of Object.values(textures)) t.destroy()
      texture.destroy(true)
    },
  }
}

function conditions(to: string) {
  const live = { input: 'dead', op: 'Equals', value: to === 'dead' } as const
  if (to === 'dead') return [live]
  const grounded = to === 'run' || to === 'idle'
  const contact = { input: 'grounded', op: 'Equals', value: grounded } as const
  const op = grounded ? to === 'run' ? 'NotEquals' : 'Equals' : to === 'rise' ? 'LessThan' : 'GreaterThan'
  // Vertical speeds are multiples of half a pixel. The apex belongs to the falling pose.
  return [live, contact, { input: grounded ? 'vx' : 'vy', op, value: grounded || to === 'rise' ? 0 : -physics.gravity / 2 } as const]
}
