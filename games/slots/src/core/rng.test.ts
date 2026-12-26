import { describe, expect, test } from 'vitest'
import { belowFrom, chachaBlock, createRng, limitFor, newSeed, seedFromHex } from './rng.ts'

const constants = [0x61707865, 0x3320646e, 0x79622d32, 0x6b206574]
const bytes = (words: Uint32Array) => Array.from(new Uint8Array(words.buffer), b => b.toString(16).padStart(2, '0')).join('')
const ascending = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0')).join('')

describe('ChaCha20 (RFC 8439)', () => {
  test('section 2.3.2 block', () => {
    const out = new Uint32Array(16)
    chachaBlock(new Uint32Array([...constants, ...seedFromHex(ascending), 1, 0x09000000, 0x4a000000, 0]), out)
    expect(bytes(out)).toBe('10f1e7e4d13b5915500fdd1fa32071c4c7d1f4c733c068030422aa9ac3d46c4e' +
      'd2826446079faa0914c2d705d98b02a2b5129cd1de164eb9cbd083e8a2503c4e')
  })

  test('appendix A.1 vectors 1 and 2: zero key, blocks 0 and 1', () => {
    const rng = createRng(seedFromHex('0'.repeat(64)), 0, 0)
    const words = Uint32Array.from({ length: 32 }, () => rng.u32())
    expect(bytes(words.slice(0, 16))).toBe('76b8e0ada0f13d90405d6ae55386bd28bdd219b8a08ded1aa836efcc8b770dc7' +
      'da41597c5157488d7724e03fb8d84a376a43b8f41518a11cc387b669b2ee6586')
    expect(bytes(words.slice(16))).toBe('9f07e7be5551387a98ba977c732d080dcb0f29a048e3656912c6533e32ee7aed' +
      '29b721769ce64e43d57133b074d839d531ed1f28510afb45ace10a1f4b794d6f')
  })
})

test('the tail of the range is rejected, not folded', () => {
  expect(limitFor(3)).toBe(2 ** 32 - 1)
  expect(limitFor(2 ** 31 + 1)).toBe(2 ** 31 + 1)
  const words = [2 ** 32 - 1, 2 ** 32 - 1, 5]
  expect(belowFrom(() => words.shift()!, 3)).toBe(2)
  expect(words).toEqual([])
  expect(() => limitFor(0)).toThrow(RangeError)
  expect(() => limitFor(1.5)).toThrow(RangeError)
})

test('every value of a small range is equally likely', () => {
  const rng = createRng(seedFromHex('2a'.padStart(64, '0')), 9)
  const n = 47, draws = 470_000
  const seen = Array<number>(n).fill(0)
  for (let i = 0; i < draws; i++) seen[rng.below(n)]!++
  const chi = seen.reduce((sum, x) => sum + (x - draws / n) ** 2 / (draws / n), 0)
  expect(chi).toBeLessThan(81.4) // 99.9% point, 46 degrees of freedom
})

test('a round has its own stream, whatever was drawn before', () => {
  const seed = seedFromHex('ab'.repeat(32))
  const a = createRng(seed, 1, 7)
  const first = Array.from({ length: 40 }, () => a.u32())
  a.select(2 ** 40)
  a.u32()
  a.select(7)
  expect(Array.from({ length: 40 }, () => a.u32())).toEqual(first)
  expect(createRng(seed, 2, 7).u32()).not.toBe(first[0])
  expect(createRng(seed, 1, 8).u32()).not.toBe(first[0])
  expect(newSeed()).toMatch(/^[0-9a-f]{64}$/)
  expect(() => seedFromHex('xyz')).toThrow(RangeError)
})
