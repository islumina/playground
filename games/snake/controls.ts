export const bindings = {
  keys:{ ArrowUp:'up', KeyW:'up', ArrowRight:'right', KeyD:'right', ArrowDown:'down', KeyS:'down',
    ArrowLeft:'left', KeyA:'left', Enter:'start', NumpadEnter:'start', Space:'pause', Escape:'pause', KeyP:'pause' },
  gestures:{ swipe:{ up:'up', right:'right', down:'down', left:'left' }, belowHeader:true },
  pad:{ up:'up', right:'right', down:'down', left:'left', start:'menu', south:'start' },
} as const
