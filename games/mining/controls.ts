export const bindings = {
  keys:{ ArrowLeft:'left', ArrowRight:'right', ArrowUp:'up', ArrowDown:'down', Space:'next', Enter:'next',
    NumpadEnter:'next', KeyB:'build', KeyS:'sell', KeyU:'forge', KeyM:'mute', '?':'help' },
  pad:{ left:'left', right:'right', up:'up', down:'down', south:'next', start:'next',
    west:'build', east:'sell', north:'forge', select:'mute' },
  gestures:{ tap:'plot' },
  repeat:['left','right','up','down'],
} as const
