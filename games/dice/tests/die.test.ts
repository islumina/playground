import { expect, test } from 'vitest'
import { corners, digits, frame, inradius, normals, path, resting, rotate } from '../die'

test('a fair d10: congruent planar faces, opposite faces add up to nine', () => {
  expect([...digits].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  for (let face = 0; face < 10; face++) {
    const { n } = frame(face)
    const reach = corners.map(c => c[0] * n[0] + c[1] * n[1] + c[2] * n[2])
    expect(reach.filter(d => Math.abs(d - inradius) < 1e-9)).toHaveLength(4)
    expect(Math.max(...reach)).toBeCloseTo(inradius, 9)
  }
  for (let i = 0; i < 5; i++) expect(digits[i]! + digits[i + 5]!).toBe(9)
  expect(normals).toHaveLength(5)
})

test('every digit ends on top, upright, lying on the felt and never below it', () => {
  for (let digit = 0; digit < 10; digit++) {
    const { n, up } = frame(digits.indexOf(digit))
    expect(rotate(resting(digit, 0), n)[2]).toBeCloseTo(1, 9)
    expect(rotate(resting(digit, 0), up)[1]).toBeCloseTo(1, 9)
    for (const die of [0, 1] as const) for (let seed = 0; seed < 40; seed++) {
      const at = path(seed, die, digit)
      const last = at(1)
      expect(rotate(last.q, n)[2]).toBeCloseTo(1, 6)
      expect(rotate(last.q, up)[1]).toBeGreaterThan(.95)
      expect(last.z).toBeCloseTo(inradius, 6)
      for (let t = 0; t <= 1; t += .1) {
        const pose = at(t)
        expect(Math.min(...corners.map(c => rotate(pose.q, c)[2])) + pose.z).toBeGreaterThan(-1e-9)
      }
    }
  }
})
