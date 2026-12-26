/**
 * ChaCha20 (RFC 8439) as a counter-based random source. One 256-bit seed gives every round its own
 * stream: the nonce is (game id, round number), so any round can be replayed without the ones before it.
 */
export interface Rng {
  u32(): number
  /** Uniform integer in [0, n). Rejects the tail of the 32-bit range, so there is no modulo bias. */
  below(n: number): number
}

const span = 2 ** 32

export function chachaBlock(input: Uint32Array, out: Uint32Array) {
  out.set(input)
  const x = out
  function quarter(a: number, b: number, c: number, d: number) {
    let xa = x[a]!, xb = x[b]!, xc = x[c]!, xd = x[d]!
    xa = xa + xb | 0; xd ^= xa; xd = xd << 16 | xd >>> 16
    xc = xc + xd | 0; xb ^= xc; xb = xb << 12 | xb >>> 20
    xa = xa + xb | 0; xd ^= xa; xd = xd << 8 | xd >>> 24
    xc = xc + xd | 0; xb ^= xc; xb = xb << 7 | xb >>> 25
    x[a] = xa; x[b] = xb; x[c] = xc; x[d] = xd
  }
  for (let i = 0; i < 10; i++) {
    quarter(0, 4, 8, 12); quarter(1, 5, 9, 13); quarter(2, 6, 10, 14); quarter(3, 7, 11, 15)
    quarter(0, 5, 10, 15); quarter(1, 6, 11, 12); quarter(2, 7, 8, 13); quarter(3, 4, 9, 14)
  }
  for (let i = 0; i < 16; i++) x[i] = x[i]! + input[i]!
}

export function seedFromHex(hex: string): Uint32Array {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new RangeError('A seed is 64 hex digits')
  const words = new Uint32Array(8)
  for (let i = 0; i < 8; i++) {
    const h = hex.slice(i * 8, i * 8 + 8)
    words[i] = parseInt(h.slice(6, 8) + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2), 16)
  }
  return words
}

export function newSeed(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('')
}

export function limitFor(n: number) {
  if (!Number.isInteger(n) || n < 1 || n > span) throw new RangeError('Range must be an integer from 1 to 2^32')
  return span - span % n
}

export function belowFrom(u32: () => number, n: number) {
  const limit = limitFor(n)
  let value = u32()
  while (value >= limit) value = u32()
  return value % n
}

export function createRng(seed: Uint32Array, game: number, round = 0) {
  const input = new Uint32Array([0x61707865, 0x3320646e, 0x79622d32, 0x6b206574, ...seed, 0, game, 0, 0])
  const block = new Uint32Array(16)
  let at = 16
  function select(next: number) {
    if (!Number.isSafeInteger(next) || next < 0) throw new RangeError('Invalid round number')
    input[12] = 0
    input[14] = next % span
    input[15] = Math.floor(next / span)
    at = 16
  }
  function u32() {
    if (at === 16) {
      chachaBlock(input, block)
      input[12] = input[12]! + 1
      at = 0
    }
    return block[at++]!
  }
  select(round)
  return { u32, below: (n: number) => belowFrom(u32, n), select }
}
