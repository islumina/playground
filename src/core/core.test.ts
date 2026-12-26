import { expect, test, vi } from 'vitest'
import { createRng } from './rng'
import { canonical, hash } from './hash'
import { record, replay } from './replay'

test('restores a non-stuck zero seed', () => {
  const rng = createRng(0)
  const first = rng.next()
  const checkpoint = rng.state
  const second = rng.next()
  expect(first).not.toBe(second)
  expect(Number.isInteger(checkpoint)).toBe(true)
  rng.state = checkpoint
  expect(rng.next()).toBe(second)
})

test('canonical UTF-8 FNV and unambiguous collections', () => {
  expect(hash(null)).toBe('77074ba4')
  expect(canonical({ b: 4, a: 1 })).toBe('{"a":1,"b":4}')
  expect(hash(new Set([1, 2]))).toBe(hash(new Set([2, 1])))
  expect(hash(new Map([[2, 'x'], [3, 'y']]))).toBe(hash(new Map([[3, 'y'], [2, 'x']])))
  const values = [null, 0, -0, NaN, Infinity, -Infinity, { $number: 'NaN' },
    [1], new Set([1]), new Uint8Array([1]), new Int8Array([1]), new BigUint64Array([1n])]
  expect(new Set(values.map(hash)).size).toBe(values.length)
  const cyclic: unknown[] = []
  cyclic.push(cyclic)
  expect(() => hash(cyclic)).toThrow()
})

function counter() {
  let count = 0
  const events: number[] = []
  return {
    state: () => count, events: () => events.splice(0), dispose() {},
    step({ n }: { n: number }) { count += n; events.push(count) },
  }
}

test('drains once per step and isolates recorded inputs', () => {
  const input = { n: 3 }
  const tape = record(counter(), [input, input])
  input.n = 5
  expect(tape.events).toEqual([3, 6])
  expect(replay(counter(), tape)).toEqual(tape)
})

test('rejects non-JSON inputs before advancing', () => {
  const step = vi.fn()
  for (const bad of [undefined, NaN, Infinity, 4n, Symbol(), () => 1, new Map(), new Date(),
    new Uint8Array(), Array(2), { [Symbol()]: 1 }, { nested: undefined }]) {
    expect(() => record({ ...counter(), step }, [1, bad])).toThrow()
  }
  expect(step).not.toHaveBeenCalled()
})

test('manual steps and fractional live interpolation share the sim', async () => {
  const raf = vi.fn<(callback: FrameRequestCallback) => number>(() => 3)
  vi.stubGlobal('requestAnimationFrame', raf)
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const now = vi.spyOn(performance, 'now').mockReturnValue(100)
  try {
    const { createRunner } = await import('./runner')
    const render = vi.fn(), events = vi.fn(), dispose = vi.fn()
    const runner = createRunner({ ...counter(), dispose }, { fixed: .01, input: () => ({ n: 1 }), events, render })
    runner.step([{ n: 2 }])
    expect(render).toHaveBeenCalledWith(1)
    expect(raf).not.toHaveBeenCalled()
    runner.start()
    raf.mock.calls[0]![0](115)
    expect(render.mock.lastCall?.[0]).toBeCloseTo(.5)
    expect(events).toHaveBeenLastCalledWith([3])
    runner.dispose()
    runner.dispose()
    expect(cancelAnimationFrame).toHaveBeenCalledWith(3)
    expect(dispose).toHaveBeenCalledTimes(1)
  } finally {
    now.mockRestore()
    vi.unstubAllGlobals()
  }
})

test('runner records each stepped input once, stopping at disposal', async () => {
  const { createRunner } = await import('./runner')
  const tape: number[] = []
  const runner = createRunner({step:vi.fn(),state:()=>0,events:()=>[],dispose:vi.fn()},
    { tape, input:()=>0, render:vi.fn(), events:vi.fn() })
  runner.step([1,2])
  runner.dispose()
  runner.step([3])
  expect(tape).toEqual([1,2])
})

for (const end of ['stop','dispose'] as const) test(`input can ${end} before the current step`, async () => {
  const raf = vi.fn<(callback: FrameRequestCallback) => number>(() => 1)
  vi.stubGlobal('requestAnimationFrame', raf)
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const now = vi.spyOn(performance,'now').mockReturnValue(100)
  try {
    const { createRunner } = await import('./runner')
    const step = vi.fn(), events = vi.fn(), tape: number[] = []
    const runner = createRunner({ ...counter(), step }, {
      tape, input() { runner[end](); return 1 }, events, render:vi.fn(),
    })
    runner.start()
    raf.mock.calls[0]![0](120)
    expect(step).not.toHaveBeenCalled()
    expect(events).not.toHaveBeenCalled()
    expect(tape).toEqual([])
    runner.dispose()
  } finally {
    now.mockRestore()
    vi.unstubAllGlobals()
  }
})
