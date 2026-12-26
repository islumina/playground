import { expect, test } from 'vitest'
import { depth, pick, project, rx, ry } from '../geometry'
import { levels } from '../levels'

test('all projected centres and exposed tile surfaces across heights', () => {
  for (const l of levels) {
    l.heights.forEach((h,i) => {
      if (h < 0) return
      const {x,y} = project(i,h)
      expect(pick(l,x,y)).toBe(i)
      for (const dx of [-.6,-.3,0,.3,.6]) for (const dy of [-.3,0,.3]) {
        const a = x + dx*rx, b = y + dy*ry
        const hits = l.heights.flatMap((z,j) => {
          const p = project(j,z)
          return z >= 0 && Math.abs(a-p.x)*ry + Math.abs(b-p.y)*rx <= rx*ry ? [j] : []
        })
        expect(pick(l,a,b)).toBe(hits.at(-1))
      }
    })
  }
})

test('front high step hides the right corner but leaves the back centre exposed', () => {
  const l = levels[1]!, p = project(7,0)
  expect(depth(8)).toBeGreaterThan(depth(7))
  expect(pick(l,p.x+60,p.y+6)).toBe(8)
  expect(pick(l,p.x,p.y)).toBe(7)
})
