export const bindings = {
  keys:{ Enter:'enter', NumpadEnter:'enter', Space:'run', KeyF:'speed', KeyZ:'undo', KeyY:'redo',
    ArrowLeft:'left', ArrowRight:'right', ArrowUp:'up', ArrowDown:'down',
    Digit1:'1', Digit2:'2', Digit3:'3', Digit4:'4', Digit5:'5', Digit6:'6', Digit7:'7' },
  pad:{ left:'left', right:'right', up:'up', down:'down', south:'build', start:'run',
    lb:'previous', rb:'next', west:'undo', north:'redo', select:'speed' },
  gestures:{ tap:'tile' },
  repeat:['left','right','up','down'],
} as const
