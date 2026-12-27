import type { Frame } from '../../src/input'
import { stick } from '../../src/input/pointer'
import { dirs } from './levels'
import type { Input } from './sim'

export const bindings = {
  keys: { ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right',
    KeyW:'up', KeyA:'left', KeyS:'down', KeyD:'right', ShiftLeft:'slow', ShiftRight:'slow',
    Enter:'next', NumpadEnter:'next', KeyR:'retry', Space:'throw' },
  gestures:{ drag:{ up:'up', right:'right', down:'down', left:'left' } },
  pad: { up:'up', down:'down', left:'left', right:'right',
    south:'main', start:'start', lb:'slow', select:'retry' },
} as const

export const pick = (x: number, y: number, current?: string) => stick(x*48, y*48, current)
export function direction(action: string) {
  return dirs.find(d => d === action)
}
export function movement({ held, pressed }: Frame<string>, slow: boolean): Input {
  const d = direction(pressed.findLast(direction) ?? held.findLast(direction) ?? '')
  if (!d) return 'wait'
  return slow || held.includes('slow') ? `slow-${d}` : d
}
