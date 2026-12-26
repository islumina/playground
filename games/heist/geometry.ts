import { dirs, height, terrain, type Level, type Point } from './levels'

export function project(p:Point,z=height(p.y)) {
  return {x:48*(p.x-p.y), y:24*(p.x+p.y)-48*z}
}
export function depth(p:Point,z=height(p.y)) {
  return p.x+p.y+z*.25
}
export function stick(x:number,y:number,current?:string) {
  if (Math.hypot(x,y)<9) return
  const west=current && Math.abs(x)<6 ? current==='left'||current==='down' : x<0
  const north=current && Math.abs(y)<6 ? current==='left'||current==='up' : y<0
  return dirs[north?(west?3:0):(west?2:1)]
}

export function scenery(map:Level) {
  const tiles=[]
  for(let y=0;y<17;y++) for(let x=0;x<19;x++) {
    const p={x,y}, pos=project(p)
    tiles.push({x:pos.x-80,y:pos.y-130,width:160,height:200,p,pos,kind:terrain(map,p)})
  }
  return tiles.sort((a,b)=>depth(a.p)-depth(b.p))
}

