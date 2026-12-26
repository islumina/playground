import type { Frame } from '../../src/input'
import type { Input } from './sim'

export const bindings = {
  keys: { ArrowRight:'right', KeyD:'right', ArrowLeft:'left', KeyA:'left', Space:'jump',
    ArrowUp:'jump', KeyW:'jump', Enter:'next', NumpadEnter:'next', KeyP:'pause', Escape:'pause' },
  pad: { left:'left', 'ls-left':'left', right:'right', 'ls-right':'right', south:'main', start:'start' },
} as const

export function movement({ held, pressed }: Frame<string>): Input {
  const dir = Number(held.includes('right')) - Number(held.includes('left'))
  const jump = [...held, ...pressed].some(a => a === 'jump' || a === 'main')
  if (dir) return dir > 0 ? jump ? 'rightJump' : 'right' : jump ? 'leftJump' : 'left'
  return jump ? 'jump' : 'idle'
}
