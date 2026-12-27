export const bindings = {
  keys:{ ArrowLeft:'left', ArrowRight:'right', ArrowUp:'up', ArrowDown:'down', Space:'open', Enter:'open',
    NumpadEnter:'open', KeyF:'flag', KeyH:'hint', KeyN:'deal', KeyM:'mute', '?':'help' },
  pad:{ left:'left', right:'right', up:'up', down:'down', south:'open', west:'flag', north:'hint', start:'next', select:'mute' },
  gestures:{ tap:'tap', longPress:'hold', secondary:'flag' },
  repeat:['left','right','up','down'],
} as const
