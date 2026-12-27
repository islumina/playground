export const bindings = {
  keys:{ ArrowLeft:'left', ArrowRight:'right', ArrowUp:'up', ArrowDown:'down', Space:'pick', Enter:'pick',
    NumpadEnter:'pick', KeyZ:'undo', Backspace:'undo', KeyH:'hint', KeyT:'throw', KeyM:'mute', Escape:'release', '?':'help' },
  pad:{ left:'left', right:'right', up:'up', down:'down', south:'pick', start:'throw',
    west:'undo', east:'release', north:'hint', select:'mute' },
  gestures:{ tap:'number' },
  repeat:['left','right','up','down'],
} as const
