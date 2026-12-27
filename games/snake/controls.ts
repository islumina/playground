import type { Direction } from './sim'

export const bindings = {
  keys:{ ArrowUp:'up', KeyW:'up', ArrowRight:'right', KeyD:'right', ArrowDown:'down', KeyS:'down',
    ArrowLeft:'left', KeyA:'left', Enter:'start', NumpadEnter:'start', Space:'pause', Escape:'pause', KeyP:'pause' },
  pad:{ up:'up', right:'right', down:'down', left:'left', start:'pause', south:'start' },
} as const

type Point = Pick<PointerEvent,'pointerId' | 'clientX' | 'clientY'>

export function swipe(turn:(dir:Direction) => void) {
  let anchor:Point | undefined
  return {
    down(e:Point & Pick<PointerEvent,'button' | 'isPrimary'>) {
      if (anchor || !e.isPrimary || e.button !== 0) return
      anchor = e
    },
    move(e:Point) {
      if (anchor?.pointerId !== e.pointerId) return
      const dx = e.clientX - anchor.clientX, dy = e.clientY - anchor.clientY
      if (Math.max(Math.abs(dx),Math.abs(dy)) < 24) return
      anchor = e
      turn(Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up')
    },
    end(e?:Pick<PointerEvent,'pointerId'>) {
      if (!e || anchor?.pointerId === e.pointerId) anchor = undefined
    },
  }
}
