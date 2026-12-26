import { createRng } from '../../src/core/rng'

// A d10 is a pentagonal trapezohedron: two poles and a zigzag of ten corners.
// Opposite faces are parallel, so the face on top is level when the die lies still.
type Vec = [number, number, number]
export type Quat = [number, number, number, number]
const tau = Math.PI * 2
export const pole = 1.05
const zig = pole * (1 - Math.cos(tau / 10)) / (1 + Math.cos(tau / 10))
export const corners: Vec[] = [[0, 0, pole], [0, 0, -pole],
  ...Array.from({ length: 10 }, (_, k): Vec => [Math.cos(k * tau / 10), Math.sin(k * tau / 10), k % 2 ? zig : -zig])]
const flat = Math.hypot(pole + zig, 1)
/** Distance from the centre to every face. */
export const inradius = pole / flat
/** Outward normals of faces 0..4, around the upper pole. Face i + 5 is opposite face i. */
export const normals = Array.from({ length: 5 }, (_, i): Vec => {
  const a = i * 2 * tau / 10
  return [Math.cos(a) * (pole + zig) / flat, Math.sin(a) * (pole + zig) / flat, 1 / flat]
})
/** Digit on each face. Opposite faces add up to 9, as on a real d10. */
export const digits = [1, 7, 3, 9, 5, 8, 2, 6, 0, 4]

const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

export function multiply([a, b, c, d]: Quat, [e, f, g, h]: Quat): Quat {
  return [d * e + a * h + b * g - c * f, d * f - a * g + b * h + c * e, d * g + a * f - b * e + c * h, d * h - a * e - b * f - c * g]
}
export function turn([x, y, z]: Vec, angle: number): Quat {
  const s = Math.sin(angle / 2) / Math.hypot(x, y, z)
  return [x * s, y * s, z * s, Math.cos(angle / 2)]
}
export function rotate([x, y, z, w]: Quat, v: Vec): Vec {
  const t = cross([x, y, z], v).map(n => n * 2) as Vec
  const u = cross([x, y, z], t)
  return [v[0] + w * t[0] + u[0], v[1] + w * t[1] + u[1], v[2] + w * t[2] + u[2]]
}
/** Local frame of a face: normal, right, and up towards the pole. */
export function frame(face: number): { n: Vec, right: Vec, up: Vec } {
  const sign = face < 5 ? 1 : -1
  const n = normals[face % 5]!.map(v => v * sign) as Vec
  const p: Vec = [0, 0, sign], k = dot(p, n)
  const length = Math.hypot(p[0] - n[0] * k, p[1] - n[1] * k, p[2] - n[2] * k)
  const up = p.map((v, i) => (v - n[i]! * k) / length) as Vec
  return { n, right: cross(up, n), up }
}
/** Orientation with the digit on top, reading upright to the player after a turn of `yaw`. */
export function resting(digit: number, yaw: number): Quat {
  const { n, right, up } = frame(digits.indexOf(digit))
  // Rows right, up, n form the rotation that takes the face frame to world x, y, z.
  const [a, b, c] = right, [d, e, f] = up, [g, h, i] = n
  const w = Math.sqrt(Math.max(0, 1 + a + e + i)) / 2
  const x = Math.sqrt(Math.max(0, 1 + a - e - i)) / 2 * (Math.sign(h - f) || 1)
  const y = Math.sqrt(Math.max(0, 1 - a + e - i)) / 2 * (Math.sign(c - g) || 1)
  const z = Math.sqrt(Math.max(0, 1 - a - e + i)) / 2 * (Math.sign(d - b) || 1)
  return multiply(turn([0, 0, 1], yaw), [x, y, z, w])
}

export interface Pose { x: number, y: number, z: number, q: Quat }
const bounces = [[0, .24, 0], [.24, .52, 1.5], [.52, .72, .62], [.72, .85, .2]] as const
/** Moments a die strikes the felt, as fractions of the throw. */
export const strikes = bounces.map(b => b[1])

/** Path of one die. It is a pure function of the round and time and always ends on `digit`. */
export function path(seed: number, die: 0 | 1, digit: number) {
  const rng = createRng(seed * 2 + die)
  const spread = (n: number) => (rng.next() - .5) * 2 * n
  const home = { x: (die ? 1.32 : -1.32) + spread(.22), y: -.12 + spread(.45) }
  const from = { x: home.x * .9 + 2.2 + spread(.5), y: -5.4 - rng.next() }
  const end = resting(digit, spread(.24))
  const heading = Math.atan2(home.y - from.y, home.x - from.x) + spread(.35)
  const axis: Vec = [-Math.sin(heading), Math.cos(heading), spread(.35)]
  const total = 11 + rng.next() * 5
  return (t: number): Pose => {
    const s = Math.min(1, Math.max(0, t))
    const slide = 1 - (1 - s) ** 2.4
    const left = total * (1 - s) ** 1.45
    const q = multiply(turn(axis, -left), end)
    const low = Math.min(...corners.map(c => rotate(q, c)[2]))
    let lift = 0
    for (const [a, b, h] of bounces) if (s < b && s >= a) lift = h ? 4 * h * (s - a) * (b - s) / (b - a) ** 2 : 3.4 * (1 - (s / b) ** 2)
    return { x: from.x + (home.x - from.x) * slide, y: from.y + (home.y - from.y) * slide, z: lift - low, q }
  }
}
