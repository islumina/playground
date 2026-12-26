import { type EntityId, addComponent, createEntity, createWorld, defineTag, destroyEntity, removeComponent } from 'aiecsjs'
import { addRelation, ChildOf, getRelationTargets } from 'aiecsjs/relations'
import { adjacent, delta, dirs, levels, open, ray, reach, route, same, sight, spread, type Dir, type Point } from './levels'
import { mind } from './watch'

export const loose = defineTag()
export const inputs = ['next','wait','throw','retry',...dirs,'slow-up','slow-right','slow-down','slow-left'] as const
export type Input = typeof inputs[number]
type Phase = 'title'|'playing'|'clear'|'lost'|'won'
type Cue = 'start'|'letter'|'alert'|'stone'|'lost'|'clear'
export const stride = 14
function actor(p:Point,dir:Dir) {
  return {...p,old:p,from:p,to:p,dir,left:0,duration:0,pose:0}
}
export type Actor = ReturnType<typeof actor>
function move(a:Actor,d:Dir|undefined,duration:number,slow=false) {
  a.old={x:a.x,y:a.y}
  if (!a.left && d) {
    a.dir=d
    a.from=a.old
    a.to=adjacent(a,d)
    a.left=a.duration=duration
    a.pose=slow?2:1
  }
  if (!a.left) { a.pose=0; return }
  const k=--a.left/a.duration
  a.x=a.to.x+(a.from.x-a.to.x)*k
  a.y=a.to.y+(a.from.y-a.to.y)*k
}
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)
export function createSim(initial=0) {
  const world=createWorld(), courier=createEntity(world)
  let level=initial, tick=0, exposure=0, cooldown=0
  let phase:Phase='title'
  let stone:Point|null=null
  let player=actor(levels[initial]!.spawn,'up')
  let guards:ReturnType<typeof warden>[]=[]
  let letters:{id:EntityId,p:Point}[]=[]
  let vision=sight(levels[initial]!)
  let cues:Cue[]=[]
  function warden(path:Point[]) {
    return {body:actor(path[0]! ,route(levels[level]!,path[0]!,path[1]!)[0]!),brain:mind(),path,index:1,target:path[1]!}
  }
  function clean() {
    for (const g of guards) g.brain.dispose()
    for (const l of letters) destroyEntity(world,l.id)
  }
  function reset() {
    clean()
    tick=exposure=cooldown=0
    stone=null
    const map=levels[level]!
    player=actor(map.spawn,'up')
    guards=map.rounds.map(warden)
    vision=sight(map)
    letters=map.letters.map(p=>{
      const id=createEntity(world)
      addComponent(world,id,loose)
      return {id,p}
    })
  }
  reset()
  const held=(id:EntityId)=>getRelationTargets(world,id,ChildOf).includes(courier)
  function state() {
    return {level,tick,phase,player,exposure,cooldown,stone,
      letters:letters.map(l=>({...l,held:held(l.id)})),
      guards:guards.map(g=>({body:g.body,index:g.index,target:g.target,mode:g.brain.mode(),due:g.brain.deadline()}))}
  }
  function step(input:Input) {
    cues=[]
    if (input==='retry' || (input==='next' && phase!=='playing')) {
      if (phase==='won') level=0
      else if (phase==='clear' && input==='next') level++
      if (phase!=='title') reset()
      phase='playing'
      cues.push('start')
      return
    }
    if (phase!=='playing') return
    tick++
    const map=levels[level]!
    const d=dirs.find(dir=>input===dir || input==='slow-'+dir)
    const slow=input.startsWith('slow')
    if (!player.left && d) player.dir=d
    move(player,d && open(map,adjacent(player,d))?d:undefined,slow?24:stride,slow)
    if (cooldown > 0 && --cooldown <= 0) stone=null
    const thrown=input==='throw' && !cooldown
    if (thrown) {
      stone=player.to
      for (let i=0;i<4;i++) {
        const p=adjacent(stone,player.dir)
        if (!open(map,p)) break
        stone=p
      }
      cooldown=300
      cues.push('stone')
    }
    let seen=false
    for (const g of guards) {
      const a=g.body, v=delta[a.dir], r=distance(a,player)
      const dx=player.x-a.x, dy=player.y-a.y
      const lit=r<.45 || (r<=reach && dx*v.x+dy*v.y>=r*Math.cos(spread) &&
        r<ray(a,dx/r,dy/r,vision.nearby(a)))
      seen ||= lit
      const home=g.path[g.index]!
      const mode=g.brain.update(tick,lit,!!(thrown && stone && distance(stone,a)<9),same(a,home))
      if (lit) g.target=player.to
      else if (thrown && mode==='suspicious' && stone && distance(stone,a)<9) g.target=stone
      if (mode==='patrol' && same(a,home)) g.index=(g.index+1)%g.path.length
      if (mode==='patrol' || mode==='return') g.target=g.path[g.index]!
      const next=a.left?undefined:route(map,a,g.target)[0]
      move(a,next,mode==='chase'?19:26,mode==='suspicious')
    }
    if (seen && !exposure) cues.push('alert')
    exposure=Math.max(0,exposure+(seen?(player.pose===2?1:2):-3))
    if (exposure>=150) { phase='lost'; cues.push('lost'); return }
    for (const {id,p} of letters) if (same(p,player) && !held(id)) {
      addRelation(world,id,ChildOf,courier)
      removeComponent(world,id,loose)
      cues.push('letter')
    }
    if (same(player,map.exit) && letters.every(l=>held(l.id))) {
      phase=level===levels.length-1?'won':'clear'
      cues.push('clear')
    }
  }
  return {world,step,state,events:()=>cues,dispose:clean}
}
export type State = ReturnType<ReturnType<typeof createSim>['state']>
