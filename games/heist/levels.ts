import { createQuadtree, type AABB } from 'aiquadtreejs'

export type Point = { x: number, y: number }
export const dirs = ['up','right','down','left'] as const
export type Dir = typeof dirs[number]
export const delta = {
  up: { x:0, y:-1 }, right: { x:1, y:0 }, down: { x:0, y:1 }, left: { x:-1, y:0 },
}
export function adjacent(p: Point, d: Dir) {
  return { x:p.x + delta[d].x, y:p.y + delta[d].y }
}
export const same = (a: Point,b: Point) => a.x === b.x && a.y === b.y
export const height = (y: number) => Math.max(0, Math.min(1, (7-y)/2))
const points = (...pairs: [number,number][]) => pairs.map(([x,y]) => ({x,y}))
export const levels = [
  {
    name:'Salt Wharf', stairs:[2,14],
    spawn:{x:4,y:12}, exit:{x:16,y:3}, letters:points([4,9],[13,12],[7,3]),
    walls:points([3,10],[3,11],[7,9],[8,9],[9,9],[11,13],[11,14],[12,4],[12,3],[2,3]),
    crates:points([6,13],[6,11],[10,11],[14,9],[15,9],[9,4],[4,2],[16,13],[14,11],[14,10],[8,4],[5,4],[9,12],[6,3]),
    rounds:[points([8,12],[8,10],[5,10],[5,14],[8,14]),points([17,8],[17,11],[15,11],[15,10]),points([4,5],[2,5],[2,4],[4,4])],
  },{
    name:'Bell Court', stairs:[3,10,15],
    spawn:{x:15,y:14}, exit:{x:2,y:2}, letters:points([10,13],[3,10],[15,3]),
    walls:points([12,14],[12,13],[12,12],[7,10],[7,9],[7,8],[4,12],[5,12],[6,12],[7,2],[7,3],[12,4],[13,4],[14,4]),
    crates:points([14,12],[16,11],[10,9],[8,12],[2,8],[5,4],[10,2],[16,4],[15,9],[17,10],[2,11],[3,12]),
    rounds:[points([13,10],[16,10],[16,13],[13,13]),points([2,14],[2,12],[1,12],[1,14]),points([11,14],[11,11],[8,11],[8,14]),points([17,9],[16,9],[16,7],[17,7])],
  },{
    name:'Moon Archive', stairs:[4,12],
    spawn:{x:3,y:13}, exit:{x:16,y:13}, letters:points([3,3],[15,2],[12,11]),
    walls:points([5,11],[6,11],[7,11],[7,12],[7,13],[10,8],[10,9],[10,10],[14,12],[14,13],[14,14],[6,3],[6,4],[10,2],[10,3],[14,4],[15,4]),
    crates:points([3,10],[5,14],[8,8],[13,9],[16,10],[8,2],[12,2],[4,4],[12,12],[11,11],[11,3],[16,2],[16,4],[15,3],[12,4],[9,2],[3,2],[2,3],[2,4],[7,2],[11,4],[11,5],[4,12],[7,4],[2,7]),
    rounds:[points([5,8],[5,9],[1,9],[1,7],[5,7]),points([1,2],[1,5]),points([10,4],[8,4],[8,3],[9,3]),points([17,5],[17,3],[16,3],[17,3]),points([9,14],[9,12],[11,12],[11,14])],
  },
]
export type Level = typeof levels[number]
export function terrain(level: Level, {x,y}: Point) {
  if (x<0 || x>18 || y<0 || y>16) return 'sea'
  if (x===0 || x===18 || y===0 || y===16) return 'wall'
  if (y===6) return level.stairs.includes(x) ? 'stairs' : 'wall'
  if (level.walls.some(p=>same(p,{x,y}))) return 'wall'
  return level.crates.some(p=>same(p,{x,y})) ? 'crate' : 'floor'
}
export function open(level: Level, p: Point) {
  const t = terrain(level,p)
  return t==='stairs' || t==='floor'
}

export function route(level: Level, start: Point, end: Point): Dir[] {
  const queue = [{p:start,path:[] as Dir[]}]
  const seen = new Set([start.x+19*start.y])
  for (const {p,path} of queue) {
    if (same(p,end)) return path
    for (const d of dirs) {
      const q = adjacent(p,d), id = q.x+19*q.y
      if (!seen.has(id) && open(level,q)) {
        seen.add(id)
        queue.push({p:q,path:[...path,d]})
      }
    }
  }
  throw Error('Unreachable tile '+JSON.stringify({start,end}))
}

export function spatial<T extends AABB>(items: T[], bounds: AABB) {
  const tree = createQuadtree<T>({bounds})
  for (const item of items) tree.insert(item)
  return (b:AABB) => tree.retrieve(b).filter(a=>a.x<b.x+b.width && b.x<a.x+a.width &&
    a.y<b.y+b.height && b.y<a.y+a.height)
}

export const reach = 5.2, spread = .53
export function sight(level: Level) {
  const blocks:AABB[] = []
  for (let y=0;y<17;y++) for (let x=0;x<19;x++)
    if (!open(level,{x,y})) blocks.push({x:x-.5,y:y-.5,width:1,height:1})
  const query = spatial(blocks,{x:-1,y:-1,width:21,height:19})
  function nearby(p:Point) {
    return query({x:p.x-reach,y:p.y-reach,width:reach*2,height:reach*2})
  }
  return {blocks,nearby}
}

// Slab intersections keep the cone and detection on the same collision edges.
export function ray(p:Point, dx:number, dy:number, blocks:AABB[]) {
  let length = reach
  for (const b of blocks) {
    const x = (b.x-p.x)/(dx || 1e-12), u = (b.x+1-p.x)/(dx || 1e-12)
    const y = (b.y-p.y)/(dy || 1e-12), v = (b.y+1-p.y)/(dy || 1e-12)
    const enter = Math.max(Math.min(x,u),Math.min(y,v))
    if (enter>=0 && enter<=Math.min(Math.max(x,u),Math.max(y,v))) length=Math.min(length,enter)
  }
  return length
}
