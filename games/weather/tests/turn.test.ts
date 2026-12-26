import { expect, test } from 'vitest'
import { fields } from '../rules'
import { centre, ease, field, goal, under } from '../turn'

test('the wheel comes to rest with the drawn field under the pointer, from any start', () => {
  for (let stop = 0; stop < fields; stop++) for (const from of [0, 1.234, 77, 9000]) for (const lean of [-1, -.4, 0, 1]) {
    const end = goal(from, stop, lean)
    expect(under(end)).toBe(stop)
    expect(end - from).toBeGreaterThanOrEqual(Math.PI * 8 - 1e-9)
    expect(end - from).toBeLessThan(Math.PI * 10 + 1e-9)
    // Never on the line between two fields.
    const off = Math.abs(((end + centre(stop) + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI)
    expect(off).toBeLessThan(field * .4)
  }
})

test('the spin starts and ends still, never turns back and has no jump', () => {
  expect(ease(0)).toBe(0)
  expect(ease(1)).toBeCloseTo(1, 12)
  let last = 0
  for (let i = 1; i <= 1000; i++) {
    const now = ease(i / 1000)
    expect(now).toBeGreaterThanOrEqual(last)
    expect(now - last).toBeLessThan(.004)
    last = now
  }
})
