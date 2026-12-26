import { Container, Graphics, type Sprite, type Renderer } from 'pixi.js'
import { perspective } from '../../src/core/perspective'
import { sheet } from './actors'
import { height, levels, tile, width } from './levels'
import { still } from '../../src/ui/still'
import { bug, camera, ferryX, physics, type State } from './sim'

const gold = 0xffdb58, paper = 0xfff3cc, jade = 0x59f5ce, ink = 0x211c40, coral = 0xff405c
type Level = typeof levels[number]
const horizon = 64, centre = width/2
const project = perspective(centre,horizon,16)
const middle = project(0,0,1)

function scenery(stage: Container) {
  const sky = new Graphics(), clouds = new Graphics(), peaks = new Graphics()
  const hills = new Graphics(), quay = new Graphics(), reeds = new Graphics()
  const layers = [sky,clouds,peaks,hills,quay,reeds]
  stage.addChild(sky,clouds,peaks,hills,quay)
  return {
    reeds,
    scroll(offset: number) {
      if (still) return
      sky.x = -offset*.025
      clouds.x = -offset*.075
      peaks.x = -offset*.14
      hills.x = -offset*.24
      quay.x = -offset*.4
      reeds.x = -offset*1.25
    },
    paint(level: number) {
      for (const g of layers) g.clear()
      const colour = [0xff9978,0xf38499,0xb881ce,0x8476d3][level]!
      sky.rect(0,0,560,height).fill(colour)
      for (let i=0;i<12;i++) sky.rect(0,20+i*16,560,height).fill({ color: paper, alpha: .035 })
      sky.circle(373,82,66).fill({color:paper,alpha:.12}).circle(373,82,55).fill({color:paper,alpha:.24})
        .circle(373,82,44).fill(paper)
      for (let i=0;i<7;i++) {
        const x = i*107, y = 36+(i*47)%78
        clouds.roundRect(x,y,74,5,2).roundRect(x+20,y-7,36,9,4).fill({ color: paper, alpha: .55 })
          .roundRect(x+42,y+9,45,2,1).fill({color:paper,alpha:.35})
      }
      for (let i=0;i<9;i++) {
        const x = i*96, y = 97+(i*67)%74
        peaks.poly([x-112,260,x,y,x+112,260]).fill(0x94558a)
          .poly([x-112,260,x,y,x-19,155+y/2]).fill(0xb86b90)
          .poly([x-22,y+32,x,y,x+22,y+32,x+3,y+19,x-9,y+33,x-12,y+23]).fill(0xffc2ae)
      }
      peaks.rect(0,0,720,height).fill({color:colour,alpha:.28})
      for (let i=0;i<10;i++) {
        const x = i*97, y = 175+(i*43)%67
        hills.poly([x-108,290,x,y,x+108,290]).fill(0x554176)
        if (i%3 !== 1) continue
        for (let k=0;k<3;k++) {
          const a = 29-k*5, b = y-12-k*19
          hills.rect(x-a/2,b,a,23).poly([x-a,b+5,x-a/3,b-5,x,b-14,x+a/3,b-5,x+a,b+5]).fill(0x554176)
          for (const d of [-6,0,6]) hills.rect(x+d-1,b+7,3,6).fill(gold)
        }
      }
      hills.rect(0,155,820,135).fill({color:colour,alpha:.13})
      quay.rect(0,275,1040,45).fill(0x372a5a)
      for (let i=0;i<50;i++) quay.rect(i*21,278+(i*13)%42,13,2).fill(0x9972b8)
      for (let i=0;i<10;i++) {
        const x = 50+i*231
        for (const d of [-1,1,2]) reeds.poly([x,322,x+d*8,305,x+d*16,299+5*d,x+5,322]).fill(0x17142b)
      }
    },
  }
}

// Connect the exposed edges of a front rectangle to the rear plane.
function slab(g: Graphics, x: number, y: number, w: number, h: number, top: number,
  left: boolean, right: boolean, bottom: boolean) {
  const a = project(x,y,2), b = project(x+w,y+h,2)
  if (left && x>centre) g.poly([a.x,a.y,x,y,x,y+h,a.x,b.y]).fill(0x75649c)
  if (right && x+w<centre) g.poly([x+w,y,b.x,a.y,b.x,b.y,x+w,y+h]).fill(0x211937)
  if (bottom && y+h<horizon) g.poly([x,y+h,x+w,y+h,b.x,b.y,a.x,b.y]).fill(ink)
  if (top && y>horizon) g.poly([x,y,x+w,y,b.x,a.y,a.x,a.y]).fill(top)
}

function terrain(back: Graphics, front: Graphics, l: Level, offset: number, boat: number, hare: Sprite) {
  back.clear()
  front.clear()
  // The rear plane brings one extra column into view at each edge.
  const first = Math.max(0,Math.floor(offset/tile)-1)
  const last = Math.ceil((offset+width)/tile)+1
  for (let j=l.grid.length-1;j>=0;j--) {
    const row = l.grid[j]!, y = j*tile
    for (let i=first;i<Math.min(row.length,last);i++) {
      const x = i*tile-offset, c = row[i]
      if (c === '#') {
        const open = l.grid[j-1]?.[i] !== '#'
        slab(back,x,y,tile,tile,open ? i%2 ? 0x4cdbbf : 0x40cbb8 : 0,
          row[i-1] !== '#',row[i+1] !== '#',l.grid[j+1]?.[i] !== '#')
        front.rect(x,y,tile,tile).fill(ink).roundRect(x+1,y+1,30,30,4).fill(0x453967)
          .poly([x+3,y+28,x+28,y+4,x+28,y+28]).fill(0x302750)
        if (open) {
          const a = project(x,y,2), b = project(x+tile,y,2)
          back.rect(a.x,a.y,b.x-a.x,2).fill(0x227f89)
          front.rect(x,y,32,8).fill(0x207679).rect(x,y,32,3).fill(jade)
            .roundRect(x+5,y+4,5,9,2).fill(0x207679)
        }
      } else if (c === '=') {
        slab(back,x,y,tile,9,i%2 ? 0xffdfa1 : paper,row[i-1] !== '=',row[i+1] !== '=',true)
        // Let the hare show through the lip during a one-way crossing.
        const feet = project(hare.x-offset,hare.y,1)
        const alpha = Math.abs(feet.x-x-16)<32 && feet.y>y && feet.y<y+48 ? .3 : 1
        front.rect(x,y,32,9).fill({color:ink,alpha}).rect(x+1,y,30,4).fill({color:paper,alpha})
          .poly([x+11,y+17,x+16,y+11,x+21,y+17]).fill({color:paper,alpha})
      }
    }
  }
  if (l.ferry) {
    const y = l.ferry.y, x = boat-offset, a = physics.ferryHalf
    slab(back,x-a,y,2*a,17,0xffee99,true,true,true)
    for (let i=-1;i<=1;i++) {
      const plank = project(x+i*24,y,2)
      back.moveTo(plank.x,plank.y).lineTo(x+i*24,y).stroke({width:1.5,color:0xeeb257})
    }
    front.rect(x-a,y,2*a,17).fill(ink).rect(x-a+2,y,2*a-4,14).fill(0xe69437)
      .rect(x-a,y,2*a,4).fill(gold)
    for (const d of [-1,1]) front.poly([x+d*20,y+5,x+d*29,y+9,x+d*20,y+13]).fill(ink)
  }
}

function props(g: Graphics, l: Level) {
  g.clear()
  l.grid.forEach((row,j) => [...row].forEach((c,i) => {
    if (c !== '^') return
    const y = (j+1)*tile
    for (const x of [i*tile+1,i*tile+16]) g.ellipse(x+10,y+2,10,3).fill({color:ink,alpha:.35})
      .poly([x,y,x+7,y-21,x+15,y]).fill(coral).stroke({width:2,color:ink})
      .poly([x+7,y-19,x+14,y-1,x+9,y-1]).fill(0xb92459)
      .poly([x+5,y-12,x+7,y-20,x+10,y-12]).fill(paper)
  }))
  const {x,y} = l.goal
  g.ellipse(x+5,y+2,33,5).fill({color:ink,alpha:.3})
    .roundRect(x-32,y-92,52,89,20).fill(0xe38a3a)
    .roundRect(x-25,y-87,50,87,22).fill(ink).stroke({width:4,color:gold})
    .roundRect(x-18,y-80,36,80,18).fill(0x5767a0)
    .poly([x-10,y-59,x+11,y-46,x-10,y-33]).fill(paper)
    .rect(x-31,y-84,62,6).fill(coral).rect(x-36,y-92,72,8).fill(ink)
    .poly([x-36,y-92,x-42,y-97,x+30,y-97,x+36,y-92]).fill(gold)
    .poly([x-42,y-97,x-36,y-92,x-36,y-84,x-42,y-89]).fill(0xb95861)
}

function shadow(g: Graphics, l: Level, boat: number, x: number, feet: number) {
  const col = Math.floor(x/tile)
  let y = l.ferry && feet<=l.ferry.y && Math.abs(x-boat)<physics.ferryHalf ? l.ferry.y : Infinity
  for (let j=Math.ceil(feet/tile);j<l.grid.length;j++) {
    const c = l.grid[j]?.[col]
    if (c === '#' || c === '=') { y = Math.min(y,j*tile); break }
  }
  if (!Number.isFinite(y)) return
  const k = 1/(1+(y-feet)/100)
  for (const r of [1,.8,.6]) g.ellipse(x+4,y+2,17*k*r,5*k*r).fill({color:ink,alpha:.24*k})
}

export function createView(app: { stage: Container, renderer: Pick<Renderer, 'generateTexture'>, render(): void }) {
  const atlas = sheet(app.renderer)
  const scene = scenery(app.stage)
  const back = app.stage.addChild(new Graphics({label:'back'}))
  const plane = app.stage.addChild(new Container({label:'middle',x:middle.x,y:middle.y,scale:middle.k}))
  const world = plane.addChild(new Container())
  const front = app.stage.addChild(new Graphics({label:'front'}))
  app.stage.addChild(scene.reeds)
  const shade = world.addChild(new Graphics())
  const landmarks = world.addChild(new Graphics())
  const flag = world.addChild(new Graphics())
  flag.rect(-2,-64,4,64).fill(ink).circle(0,-64,5).fill(gold)
  const cloth = world.addChild(new Graphics())
  cloth.poly([0,-60,31,-60,23,-50,31,-40,0,-40]).fill(0xffffff)
    .stroke({ width: 2, color: ink }).rect(10,-57,4,14).rect(5,-52,14,4).fill(ink)
  const coins = Array.from({length:Math.max(...levels.map(l => l.coins.length))},() =>
    world.addChild(new Graphics()).circle(2,2,10).fill(0x9f4534).circle(0,0,10).fill(gold)
      .stroke({width:1.5,color:0x85394a}).circle(0,0,7).stroke({width:2,color:paper})
      .rect(-2,-4,4,8).fill(0xd27c29))
  const hare = atlas.actor('hare')
  const bugs = Array.from({ length: Math.max(...levels.map(l => l.bugs.length)) }, () => atlas.actor('bug'))
  world.addChild(...bugs.map(b => b.sprite), hare.sprite)
  let previous: State, current: State
  return {
    advance(s: State) {
      const l = levels[s.level]!
      if (current?.level !== s.level) {
        scene.paint(s.level)
        props(landmarks,l)
        flag.position.copyFrom(l.flag)
        cloth.position.copyFrom(l.flag)
        l.coins.forEach(({x,y},i) => coins[i]!.position.set(x,y-tile/2))
      }
      previous = current && s.tick > current.tick && s.level === current.level ? current : s
      if (!current || s.tick !== current.tick || s.phase !== current.phase) {
        if (!s.tick) for (const a of [hare, ...bugs]) a.anim.reset()
        hare.sync(s)
        bugs.forEach((a,i) => {
          a.sprite.visible = i < l.bugs.length
          if (a.sprite.visible) a.sync(bug(l,i,s))
        })
      }
      current = s
    },
    render(alpha: number) {
      const a = previous, b = current, l = levels[b.level]!
      const mix = (u: number,v: number) => u + alpha*(v-u)
      world.x = -mix(camera(l,a),camera(l,b))
      const boat = mix(ferryX(l,a.tick),ferryX(l,b.tick))
      scene.scroll(-world.x)
      cloth.tint = b.saved ? jade : paper
      coins.forEach((coin,i) => { coin.visible = i<l.coins.length && !(b.coins & (1<<i)) })
      hare.sprite.position.set(mix(a.x,b.x),mix(a.y,b.y))
      hare.sprite.scale.x = b.facing
      terrain(back,front,l,-world.x,boat,hare.sprite)
      scene.reeds.visible = !still && hare.sprite.y < 286
      shadow(shade.clear(),l,boat,hare.sprite.x,hare.sprite.y)
      l.bugs.forEach((_,i) => {
        const sprite = bugs[i]!.sprite, enemy = bug(l,i,b)
        sprite.position.set(mix(bug(l,i,a).x,enemy.x),enemy.y)
        sprite.scale.x = enemy.vx || 1
        shadow(shade,l,boat,sprite.x,sprite.y)
      })
      app.render()
    },
    dispose() {
      for (const a of [hare, ...bugs]) a.anim.dispose()
      atlas.dispose()
    },
  }
}
