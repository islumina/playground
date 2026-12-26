import { directions } from './sim'

export const bindings = {
  keys: { ArrowUp:'up', KeyW:'up', ArrowRight:'right', KeyD:'right', ArrowDown:'down', KeyS:'down',
    ArrowLeft:'left', KeyA:'left', KeyZ:'undo', KeyY:'redo', KeyR:'restart', Enter:'next', NumpadEnter:'next' },
  pad: { up:'up', right:'right', down:'down', left:'left', 'ls-up':'up', 'ls-right':'right',
    'ls-down':'down', 'ls-left':'left', west:'undo', north:'redo', select:'restart', start:'next', south:'next' },
  repeat: [...directions, 'undo', 'redo'],
} as const
