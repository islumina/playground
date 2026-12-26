import { afterEach, expect, test, vi } from 'vitest'
import { canPlay, unlockAudio } from './audio'

const ctx = vi.hoisted(() => ({state:'suspended'}))
vi.mock('howler', () => ({Howler:{ctx}}))
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  ctx.state = 'suspended'
})

test('F14 missing user activation preserves playback', () => {
  vi.stubGlobal('navigator',{})
  expect(canPlay()).toBe(true)
  vi.stubGlobal('navigator',{userActivation:{hasBeenActive:false}})
  expect(canPlay()).toBe(false)
})

test('F13 bounded unlock checks actual audio state and permits another attempt', async () => {
  vi.useFakeTimers()
  const unlock = vi.fn<() => Promise<void>>()
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockRejectedValueOnce(Error('denied'))
    .mockResolvedValueOnce(undefined)
    .mockImplementationOnce(async () => { ctx.state = 'running' })
  const pending = unlockAudio({unlock})
  await vi.advanceTimersByTimeAsync(600)
  expect(await pending).toBe(false)
  expect(await unlockAudio({unlock})).toBe(false)
  expect(await unlockAudio({unlock})).toBe(false)
  expect(await unlockAudio({unlock})).toBe(true)
  expect(vi.getTimerCount()).toBe(0)
})
