import { Container, Graphics, type Application, type Sprite } from 'pixi.js'
import { defineQuery, runQuery, type World } from 'aiecsjs'
import { onAdd, onRemove } from 'aiecsjs/observers'
import { animator } from './animation'
import { atlas } from './art'
import { depth, project, scenery } from './geometry'
import { delta, levels, ray, reach, sight, spatial, spread, type Level } from './levels'
import { still } from '../../src/ui/still'
import { loose, type Actor, type State } from './sim'

const looseMail=defineQuery([loose])

export function createView(app:Application, world:World) {
  const art=atlas()
  const water=app.stage.addChild(new Graphics())
  function ripple() {
    water.clear()
    for(let i=1;i<210;i++) {
      const x=i*313%app.screen.width, y=i*i*17%app.screen.height
      water.roundRect(x,y,8+i%26,2,1).fill({color:0x5187af,alpha:.07+(i%7)*.015})
      if(i%9===0) water.roundRect(x+6,y+6,7,2,1).fill({color:0x70bed4,alpha:.22})
    }
  }
  const scene=app.stage.addChild(new Container())
  const floor=scene.addChild(new Container()), shade=scene.addChild(new Container())
  const light=scene.addChild(new Graphics()), field=scene.addChild(new Container())
  field.sortableChildren=true
  const fx=scene.addChild(new Graphics())
  const mail=new Map<number,Sprite>()
  function add(id:number) { mail.set(id,field.addChild(art.sprite('letter'))) }
  const offAdd=onAdd(world,loose,add)
  const offRemove=onRemove(world,loose,id=>{mail.get(id)?.destroy(); mail.delete(id)})
  for(const id of runQuery(world,looseMail)) add(id)
  const gate=field.addChild(art.sprite('exit'))
  const maxGuards=Math.max(...levels.map(m=>m.rounds.length))
  const actors=[animator('courier'),...Array.from({length:maxGuards},()=>animator('warden'))].map(anim=>({
    anim,s:field.addChild(art.sprite('outline')),shadow:shade.addChild(art.sprite('shadow')),
    outline:scene.addChild(art.sprite('outline')),
  }))
  function build(map:Level) {
    const tiles=scenery(map).map(tile=>{
      const {p,pos,kind}=tile
      const n=(p.x*23+p.y*17+p.x*p.y)%13
      const base=floor.addChild(art.sprite(kind==='stairs'?'stairs':'tile'+(p.y<6?4+n%2:n%4)))
      base.tint=[0xffffff,0xffc4e9,0xabffef][level]!
      const parts=[base]
      if(kind==='wall'||kind==='crate') {
        const s=field.addChild(art.sprite(kind==='wall' && (p.x+2*p.y)%5===0?'wall-lit':kind))
        s.zIndex=depth(p)
        parts.push(s,shade.addChild(art.sprite('shadow')))
      }
      for(const s of parts) { s.position.set(pos.x,pos.y); s.visible=false }
      return {...tile,parts}
    })
    const query=spatial(tiles,{x:-1000,y:-250,width:2100,height:1250})
    let visible:typeof tiles=[]
    return {
      vision:sight(map),
      cull() {
        for(const t of visible) for(const s of t.parts) s.visible=false
        visible=query({x:-scene.x,y:-scene.y,width:app.screen.width,height:app.screen.height})
        for(const t of visible) for(const s of t.parts) s.visible=true
        return visible
      },
      destroy(){for(const t of tiles) for(const s of t.parts) s.destroy()},
    }
  }
  let level=-1, board:ReturnType<typeof build>
  function show(s:State,alpha:number) {
    const map=levels[s.level]!
    if(level!==s.level) { board?.destroy(); level=s.level; board=build(map) }
    function mix(a:Actor) {
      return {x:a.old.x+(a.x-a.old.x)*alpha,y:a.old.y+(a.y-a.old.y)*alpha}
    }
    const focus=project(mix(s.player)), w=app.screen.width,h=app.screen.height
    const intro=s.phase==='title'
    scene.position.set(Math.round(w*(intro && w>600?.62:.5)-focus.x),
      Math.round(h*(intro && w<=600?.73:.54)-focus.y))
    const visible=board.cull()
    light.clear()
    fx.clear()
    const exit=project(map.exit)
    gate.position.set(exit.x,exit.y)
    gate.zIndex=depth(map.exit)
    gate.alpha=s.letters.every(l=>l.held)?1:.55
    for (const l of s.letters) if (!l.held) {
      const pos=project(l.p), sprite=mail.get(l.id)!
      sprite.position.set(pos.x,pos.y+(still?0:Math.sin(s.tick*.07)*3))
      sprite.zIndex=depth(l.p)
      fx.circle(pos.x,pos.y-46,3).fill(0xffda7e)
    }
    for(const [i,{anim,s:body,shadow,outline}] of actors.entries()) {
      const g=s.guards[i-1], a=i===0?s.player:g?.body
      body.visible=shadow.visible=!!a
      outline.visible=false
      if(!a) continue
      const p=mix(a), {x,y}=project(p)
      body.texture=art.texture(anim.frame(a,s.tick))
      body.position.set(x,y)
      body.zIndex=depth(p)+.001
      shadow.position.set(x,y)
      shadow.scale.set(.26)
      outline.visible=visible.some(t=>t.parts.length>1 && depth(t.p)>body.zIndex &&
        Math.abs(t.pos.x-x)<47 && t.pos.y-y+Math.abs(t.pos.x-x)/2<(t.kind==='wall'?86:53) && t.pos.y-y>=-16)
      outline.position.set(x,y)
      outline.tint=i?0xffac66:0x64ffdb
      if(!g) {
        light.ellipse(x,y,24,11).stroke({color:s.exposure?0xff5454:0x59ffdb,width:3})
        fx.poly([x-7,y-69,x+7,y-69,x,y-61]).fill(0x73ffde)
        continue
      }
      const v=delta[a.dir], angle=Math.atan2(v.y,v.x), blocks=board.vision.nearby(p)
      const colour=g.mode==='chase'?0xff6244:0xffbf46
      for(const k of [1,.76,.5,.28]) {
        const fan=[x,y]
        for(let j=-32;j<=32;j++) {
          const theta=angle+j*spread/32, dx=Math.cos(theta),dy=Math.sin(theta)
          const r=Math.min(ray(p,dx,dy,blocks),reach*k)
          const q=project({x:p.x+dx*r,y:p.y+dy*r})
          fan.push(q.x,q.y)
        }
        light.poly(fan).fill({color:colour,alpha:k===1?.32:.13})
      }
      if(g.mode==='chase'||g.mode==='suspicious') {
        fx.roundRect(x-3,y-92,6,13,3).circle(x,y-73,3).fill(colour)
      }
    }
    if(s.stone && s.cooldown>210) {
      const p=project(s.stone)
      const r=8+(300-s.cooldown)%30
      fx.ellipse(p.x,p.y,r,r/2).stroke({color:0xc2f9ff,width:2}).circle(p.x,p.y,5).fill(0xffffff)
    }
    app.render()
  }
  return {show,resize(screen:{width:number,height:number}){
    app.renderer.resize(screen.width,screen.height)
    ripple()
  },dispose(){
    offAdd(); offRemove()
    for(const a of actors) a.anim.dispose()
    water.destroy()
    scene.destroy({children:true})
    art.dispose()
  }}
}
