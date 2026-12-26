import { perspective } from '../../src/core/perspective'
import { bend, levels } from './levels'

const project = perspective(480, 214, 10)
const stride = 4
export const distance = 256

export function track(stage: number) {
  const points: { x:number, hill:number, heading:number }[] = []
  let x = 0, heading = 0
  for (let z = -12; z <= levels[stage]!.length + distance + 8; z += stride) {
    const hill = (7 + stage * 2) * Math.cos((z - 90) / 43) + 2 * Math.sin(z / 22)
    points.push({ x, hill, heading })
    x += heading * stride
    heading += bend(stage, z) * .0016
  }
  function sample(z: number) {
    const i = (z + 12) / stride, a = points[Math.floor(i)]!, b = points[Math.floor(i)+1]!
    const t = i % 1
    return { x: a.x + t*(b.x-a.x), hill: a.hill + t*(b.hill-a.hill), heading: a.heading + t*(b.heading-a.heading) }
  }
  return (at: number, lateral: number) => {
    const eye = sample(at)
    const slope = (sample(at+10).hill - eye.hill) / 10
    function point(z: number, x = 0) {
      const p = sample(z), d = z - at
      const centre = p.x - eye.x - eye.heading*d + (x - lateral*.82)/1000
      return project(480+350*centre, 490+(eye.hill-p.hill+slope*d*.45)*36, d)
    }
    const strips: { z:number, a:ReturnType<typeof project>, b:ReturnType<typeof project> }[] = []
    let lip = 600
    for (let z = Math.floor(at/stride)*stride-4; z < at+distance; z += stride) {
      const a = point(Math.max(at-4,z)), b = point(z+stride)
      // The causeway ends at the skyline. Higher inland ground can reappear beyond a dip.
      if (!stage && strips.length && b.y >= a.y) break
      if (b.y >= lip || b.y >= a.y) continue
      const t = Math.max(0,(a.y-lip)/(a.y-b.y))
      strips.push({ z, a: { x: a.x+(b.x-a.x)*t, y: Math.min(lip,a.y), k:a.k+(b.k-a.k)*t }, b })
      lip = b.y
    }
    strips.reverse()
    function visible(z: number) {
      return z >= at-1 && z < at+distance && strips.some(s => s.z <= z && z < s.z+stride && point(z).y <= s.a.y+.1)
    }
    return { point, strips, visible }
  }
}

export function farFirst(a: {z:number}, b: {z:number}) { return b.z-a.z }
