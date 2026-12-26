import { Sprite, type Application, type Texture } from 'pixi.js'
import { createPool } from 'aipooljs'
import { createSpriteAnimator } from 'aispritejs'
import schema from 'aispritejs/schema'
import { still } from '../../src/ui/still'
import { building, good, paint, sea, tile } from './art'
import { width, height, depth, project, rx, ry, rise } from './geometry'
import { levels, type Good } from './levels'
import { cycle, type Frame } from './sim'

function animation() {
  const graph = { initial:'work', inputs:{}, states:{work:{animation:'roll',loop:true}},
    animations:{roll:['0','1','2','3']}, transitions:[], defaultFrameDuration:125 }
  const rule = schema.properties.animations
  if (schema.required.some(key => !Object.hasOwn(graph,key)) ||
      Object.keys(graph.animations).length < rule.minProperties ||
      Object.values(graph.animations).some(keys => keys.length < rule.additionalProperties.minItems ||
        keys.some(k => typeof k !== rule.additionalProperties.items.type)) ||
      graph.defaultFrameDuration > schema.properties.defaultFrameDuration.maximum)
    throw Error('Invalid machine cycle')
  return createSpriteAnimator(graph)
}

export function createView(app: Application, crowd: boolean) {
  const clock = animation()
  const textures = new Map<string,Texture>()
  function texture(key: string, make: () => Texture) {
    if (!textures.has(key)) textures.set(key,make())
    return textures.get(key)!
  }
  function sprite(t: Texture, x: number, y: number, z: number) {
    const item = app.stage.addChild(new Sprite(t))
    item.scale.set(.5)
    item.position.set(x,y)
    item.zIndex = z
    return item
  }
  app.stage.sortableChildren = true
  sprite(texture('water',()=>paint(width,height,sea)),0,0,-3)
  const wave = texture('wave',()=>paint(50,12,p=>{
    p.strokeStyle='#c5fff2'
    p.lineWidth=3
    p.beginPath()
    p.moveTo(1,2)
    p.quadraticCurveTo(12,12,24,3)
    p.quadraticCurveTo(36,12,49,2)
    p.stroke()
  }))
  const waves = Array.from({length:59},(_,i)=>sprite(wave,i*113%width,(i*i*137+i*17)%height,-2))
  const land: Sprite[] = []
  const bodies = Array.from({length:25},()=>sprite(wave,0,0,0))
  const arrows = bodies.map(()=>sprite(wave,0,0,100))
  const cursor = sprite(texture('cursor',()=>paint(180,110,p=>{
    p.translate(90,55)
    p.beginPath()
    p.moveTo(-rx,0)
    p.lineTo(0,-ry)
    p.lineTo(rx,0)
    p.lineTo(0,ry)
    p.closePath()
    p.strokeStyle='#ff7c30'
    p.lineWidth=10
    p.stroke()
    p.strokeStyle='#fff6c6'
    p.lineWidth=5
    p.stroke()
  })),0,0,99)
  const pool = createPool({size:crowd?400:25,create:()=>sprite(wave,0,0,0),reset:item=>{item.visible=false}})
  const loads: Sprite[] = []
  let island = -1
  function show(s: Frame, alpha: number, focus: number, ambient: number) {
    const l = levels[s.level]!
    const time = s.time || ambient
    const pos = (i: number) => project(i,l.heights[i]!)
    if (s.level !== island) {
      island = s.level
      for (const t of land) t.destroy()
      land.length=0
      l.heights.forEach((h,i)=>{
        if (h<0) return
        const {x,y} = pos(i)
        land.push(sprite(texture('tile'+h,()=>paint(200,185,p=>tile(p,h))),x-100,y-60,depth(i)*10))
      })
    }
    waves.forEach((w,i)=>{
      const sway = still ? 0 : time
      w.x = i*113%width + 9*Math.sin(sway/24+i)
      w.alpha = .4+.3*Math.cos(sway/16+i)
    })
    cursor.visible = focus>=0
    if (focus>=0) cursor.position.set(pos(focus).x-90,pos(focus).y-55)
    clock.reset()
    clock.update(time%15*1000/30)
    const f = Number(clock.activeFrameKey)
    bodies.forEach((b,i)=>{
      const m = s.machines[i], arrow = arrows[i]!
      b.visible=!!m
      arrow.visible=!!m && m.kind!=='Port'
      if (!m) return
      const {x,y} = pos(i)
      b.texture = texture(m.kind+f+m.dir,()=>paint(180,160,p=>building(p,m.kind,f,m.dir)))
      b.position.set(x-90,y-121)
      b.zIndex=depth(i)*10+2
      const connected = s.targets[i]!>=0
      arrow.texture = texture('arrow'+connected,()=>paint(42,42,p=>{
        p.fillStyle=connected?'#065b52':'#773d31'
        p.beginPath()
        p.arc(21,21,20,0,7)
        p.fill()
        p.fillStyle=connected?'#8affc9':'#ffda86'
        p.fillRect(7,18,17,6)
        p.beginPath()
        p.moveTo(20,8)
        p.lineTo(35,21)
        p.lineTo(20,34)
        p.fill()
      }))
      arrow.anchor.set(.5)
      const dx=[1,-1,-1,1][m.dir]!, dy=[1,1,-1,-1][m.dir]!
      arrow.position.set(x+dx*20,y+dy*18)
      arrow.rotation=Math.atan2(dy*ry,dx*rx)
    })
    const n = crowd?400:s.cargo.length
    while (loads.length>n) pool.release(loads.pop()!)
    while (loads.length<n) loads.push(pool.acquire())
    loads.forEach((item,j)=>{
      const c = s.cargo[j]
      const kind: Good = crowd ? (['Wood','Clay','Brick','Plank'] as const)[j%4]! : c!.good
      item.texture = texture('good'+kind,()=>paint(80,64,p=>good(p,kind)))
      item.visible=true
      if (crowd) {
        item.scale.set(.26)
        item.position.set((j%20)*40+Math.sin(time/12+j)*8,Math.floor(j/20)*29+Math.cos(time/9+j)*7)
        item.zIndex=90+item.y/1000
        return
      }
      if (!c) return
      const {at} = c, m = s.machines[at]!, target = s.targets[at]!
      const a = pos(at), b = target<0?a:pos(target)
      const age = c.age + (s.phase==='running' && c.age>0 && c.age<cycle ? alpha-1 : 0)
      const blocked = s.cargo.some(other=>other.at===target)
      const t = blocked ? 0 : Math.max(0,(age/cycle-.4)/.6)
      const lift = m.kind==='Lift'?rise*Math.min(1,age/(cycle*.4))*(1-t):
        m.kind==='Crane'?Math.sin(t*Math.PI)*58:0
      item.position.set(a.x+(b.x-a.x)*t-40,a.y+(b.y-a.y)*t-65-lift)
      item.zIndex=10*(depth(at)+(target<0?0:depth(target)-depth(at))*t)+6
    })
    app.render()
  }
  return { show, dispose() {
    clock.dispose()
    pool.dispose()
    for (const t of textures.values()) t.destroy(true)
  } }
}
