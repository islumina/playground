export function createRng(seed: number) {
  let state = seed >>> 0
  return {
    get state() { return state },
    set state(value: number) { state = value >>> 0 },
    next() {
      state = (state + 0x6d2b79f5) >>> 0
      let t = Math.imul(state ^ state >>> 15, state | 1)
      t ^= t + Math.imul(t ^ t >>> 7, t | 61)
      return ((t ^ t >>> 14) >>> 0) / 2 ** 32
    },
  }
}
