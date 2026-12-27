import { stick } from '../../../src/input/pointer'
import { expect,it } from 'vitest'
import { createRng } from '../../../src/core/rng'
import { depth,project,scenery } from '../geometry'
import { adjacent,dirs,height,levels,ray,sight,spatial,type Point } from '../levels'
import { createSim,stride } from '../sim'

it('keys move one tile on the matching stick diagonal',()=>{
  const start=levels[0]!.spawn
  for(const [i,d] of dirs.entries()) {
    const sim=createSim()
    sim.step('next')
    for(let j=0;j<stride;j++) sim.step(d)
    const q=adjacent(start,d)
    expect(sim.state().player).toMatchObject(q)
    const x=project(q).x-project(start).x,y=project(q).y-project(start).y
    expect([x,y]).toEqual([[48,-24],[48,24],[-48,24],[-48,-24]][i])
    expect(stick(x,y)).toBe(d)
  }
  expect(stick(3,2)).toBeUndefined()
})

it('keeps the stick direction until it crosses an axis by six units',()=>{
  expect(stick(-1,-20)).toBe('left')
  expect(stick(20,1)).toBe('right')
  for(let i=0;i<60;i++) expect(stick(i%2?2:-2,-20,'up')).toBe('up')
  expect(stick(-5,-20,'up')).toBe('up')
  expect(stick(-6,-20,'up')).toBe('left')
  expect(stick(-20,5,'left')).toBe('left')
  expect(stick(-20,6,'left')).toBe('down')
  expect(stick(6,20,'down')).toBe('right')
  expect(stick(20,-6,'right')).toBe('up')
  expect(stick(-20,20,'up')).toBe('down')
  expect(stick(3,2,'right')).toBeUndefined()
})

it('orders overlapping columns like a brute-force camera ray, including stair travel',()=>{
  const rng=createRng(902)
  let overlaps=0
  // The projection discards (1,1,1). Walk a viewing ray from back to front
  // through the footprints and vertical spans, independent of the sort key.
  function hit(p:Point,r:number,h:number,u:number,v:number) {
    for(let i=-40;i<=80;i++) {
      const z=i/32
      if(z<height(p.y)||z>height(p.y)+h) continue
      if(Math.abs(u+z-p.x)<r && Math.abs(v+z-p.y)<r) return i
    }
  }
  for(let n=0;n<4000;n++) {
    const wall={x:Math.floor(rng.next()*17)+1,y:Math.floor(rng.next()*15)+1}
    const actor={x:wall.x+rng.next()*3-1.5,y:wall.y+rng.next()*3-1.5}
    if(Math.max(Math.abs(wall.x-actor.x),Math.abs(wall.y-actor.y))<.7) continue
    const z=height(actor.y)+rng.next()
    const u=actor.x-z,v=actor.y-z
    const a=hit(actor,.18,1.1,u,v),b=hit(wall,.49,1.5,u,v)
    if(a===undefined || b===undefined) continue
    overlaps++
    expect(Math.sign(depth(actor)-depth(wall))).toBe(Math.sign(a-b))
  }
  expect(overlaps).toBeGreaterThan(300)
  const p={x:5,y:5}
  expect(depth(p,1)).toBeGreaterThan(depth(p,0))
  expect(project(p,1).y).toBe(project(p,0).y-48)
})

it('culls the same scenery and clips rays at the same walls as exhaustive scans',()=>{
  const rng=createRng(225)
  for(const map of levels) {
    const tiles=scenery(map)
    const camera=spatial(tiles,{x:-1000,y:-250,width:2100,height:1250})
    const {blocks,nearby}=sight(map)
    for(let i=0;i<120;i++) {
      const x=rng.next()*1700-1000,y=rng.next()*890-250,width=i%2?456:1100
      expect(new Set(camera({x,y,width,height:620}))).toEqual(new Set(tiles.filter(t=>
        t.x+160>x && t.x<x+width && t.y+200>y && t.y<y+620)))
      const p={x:1+16*rng.next(),y:1+14*rng.next()}, angle=rng.next()*6.28
      const dx=Math.cos(angle),dy=Math.sin(angle)
      expect(new Set(nearby(p))).toEqual(new Set(blocks.filter(b=>
        b.x+1>p.x-5.2 && b.x<p.x+5.2 && b.y+1>p.y-5.2 && b.y<p.y+5.2)))
      expect(ray(p,dx,dy,nearby(p))).toBe(ray(p,dx,dy,blocks))
    }
  }
  const {blocks}=sight(levels[0]!)
  expect(ray({x:4,y:11},-1,0,blocks)).toBe(.5)
  expect(ray({x:4,y:11},1,0,blocks)).toBe(1.5)
})
