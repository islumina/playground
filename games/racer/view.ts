import { Graphics, Sprite, type Application, type Texture } from 'pixi.js'
import { createPool } from 'aipooljs'
import { atlas, sky } from './art'
import { bend, levels } from './levels'
import { distance, farFirst, track } from './road'
import { still } from '../../src/ui/still'
import { brake, halfCar, left, right, type State } from './sim'

type Camera = ReturnType<ReturnType<typeof track>>
function surface(g: Graphics, camera: Camera, stage: number) {
  const ground = [0xc87866,0x256255,0x482345][stage]!
  g.clear()
  for (const {a,b,z} of camera.strips) {
    const stripe = z%8===0
    const colour = stripe ? ground : ground+0x080408
    if (stage) g.rect(0,b.y,960,a.y-b.y+.6).fill(colour)
    function band(l: number, r: number, tint: number) {
      g.poly([a.x+l*a.k,a.y+.6,a.x+r*a.k,a.y+.6,b.x+r*b.k,b.y,b.x+l*b.k,b.y]).fill(tint)
    }
    if (!stage) band(-542,550,colour)
    band(-382,382,stripe ? 0xff4b52 : 0xfff0b2)
    band(-350,350,stripe ? 0x383853 : 0x3a3a56)
    for (const side of [-1,1]) {
      band(331*side,342*side,0xffe7ab)
      if (stripe) band(112*side,120*side,0xd3cbe0)
      band(363*side,378*side,stripe ? 0xbc3352 : 0xfac490)
    }
    if (z === levels[stage]!.length || z===0) {
      const mid = { x:(a.x+b.x)/2, y:(a.y+b.y)/2, k:(a.k+b.k)/2 }
      for (let i=-10;i<10;i++) {
        const l = i*35, r = l+35
        band(l,r,i%2 ? 0xffffff : 0x111129)
        g.poly([a.x+l*a.k,a.y,a.x+r*a.k,a.y,mid.x+r*mid.k,mid.y,mid.x+l*mid.k,mid.y]).fill(i%2 ? 0x111129 : 0xffffff)
      }
    }
    if (b.k<.17) {
      g.poly([a.x-542*a.k,a.y,a.x+550*a.k,a.y,b.x+550*b.k,b.y,b.x-542*b.k,b.y]).fill({color:stage===2?0xe24370:0xffdbbb,alpha:(.17-b.k)*3})
    }
  }
}

export function createView(app: Application) {
  const art = atlas()
  const backgrounds = levels.map((_,i)=>sky(i))
  const roads = levels.map((_,i)=>track(i))
  const back = app.stage.addChild(new Sprite(backgrounds[0]!))
  const ground = app.stage.addChild(new Graphics())
  const sprites: Sprite[] = []
  const pool = createPool({
    size: 160,
    create() {
      const sprite = new Sprite()
      sprite.anchor.set(.5,1)
      sprites.push(sprite)
      return sprite
    },
    reset(sprite) { sprite.removeFromParent() },
  })
  function put(tex: Texture, x: number, y: number, width: number, alpha: number, lean = 0) {
    const sprite = pool.acquire()
    sprite.texture = tex
    sprite.position.set(x,y)
    sprite.scale.set(width/tex.width)
    sprite.alpha = alpha
    sprite.rotation = lean
    app.stage.addChild(sprite)
  }
  function draw(s: State, old: State, ghost: State | undefined, previousGhost: State | undefined, alpha: number) {
    pool.drain()
    const mix = (a: number,b: number) => a+(b-a)*alpha
    function position(car: State['cars'][number], before: State) {
      const prev = before.cars[car.id]!
      return { x:mix(prev.x,car.x), z:mix(prev.z,car.z)/60 }
    }
    const { x, z:at } = position(s.cars[0]!,old)
    const camera = roads[s.stage]!(at,x)
    back.texture = backgrounds[s.stage]!
    back.y = Math.min(0, camera.strips[0]!.b.y-248)
    surface(ground,camera,s.stage)
    const items: { x:number, z:number, tex:Texture, width:number, alpha:number, lean:number }[] = []
    const tree = [art.palm,art.pine,art.ash][s.stage]!
    for (let z=Math.ceil(at/12)*12;z<at+distance;z+=12) {
      const side = z%24 ? 1 : -1
      items.push({ x:side*(1380+z%37*5),z,tex:tree,width:232,alpha:1,lean:0 })
      if (s.stage) items.push({ x:-side*1810,z,tex:tree,width:285,alpha:1,lean:0 })
    }
    for (let z=Math.floor(at/160)*160;z<at+distance;z+=160) {
      const dir = Math.sign(bend(s.stage,z+50))
      if (dir) for (const offset of [16,30,44]) {
        items.push({ x:-dir*1150,z:z+offset,tex:dir>0?art.right:art.left,width:95,alpha:1,lean:0 })
      }
    }
    const width = 700*halfCar/1000
    if (ghost && ghost.phase==='racing') {
      items.push({ ...position(ghost.cars[0]!,previousGhost ?? ghost),tex:art.player,width,alpha:.42,lean:0 })
    }
    for (const car of s.cars) {
      const tex = [s.keys&brake ? art.braking : art.player,art.blue,art.lime,art.gold][car.id] ?? art.traffic
      const lean = car.id || still ? 0 : ((s.keys&right ? 1:0)-(s.keys&left ? 1:0))*.085
      items.push({ ...position(car,old),tex,width,alpha:!car.id && s.stun && (still || s.stun%12<5) ? .56:1,lean })
    }
    for (const item of items.sort(farFirst)) {
      if (!camera.visible(item.z)) continue
      const p = camera.point(item.z,item.x), w = p.k*item.width
      if (p.x < -w || p.x > 960+w) continue
      const opacity = item.alpha*Math.min(1,.14+4*p.k)
      put(art.shade,p.x+w*.11,p.y+w*.17,w*1.26,opacity)
      put(item.tex,p.x,p.y,w,opacity,item.lean)
    }
    if (!still && (Math.abs(x)>1000 || s.stun>38) && s.cars[0]!.speed) {
      const p = camera.point(at,x)
      for (let i=0;i<16;i++) {
        const f = (s.tick+i*7)%24/24
        put(art.dust,p.x+(i%2?1:-1)*(36+f*36),p.y+f*82,12+f*46,.8*(1-f))
      }
    }
    app.render()
    return camera.strips.length
  }
  return {
    draw,
    dispose() {
      pool.drain()
      pool.dispose()
      for (const sprite of sprites) sprite.destroy()
      for (const texture of [...backgrounds,...Object.values(art)]) texture.destroy(true)
    },
  }
}
