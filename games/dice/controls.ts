export const bindings = {
  keys:{ Space:'roll', Enter:'roll', NumpadEnter:'roll', ArrowLeft:'left', ArrowRight:'right',
    'Shift+ArrowLeft':'less', 'Shift+ArrowRight':'more', ArrowUp:'up', ArrowDown:'down', KeyF:'swap', KeyM:'mute' },
  pad:{ left:'left', right:'right', lb:'less', rb:'more', up:'up', down:'down', south:'roll', start:'roll', west:'swap', select:'mute' },
  settings:{ keyboard:{ rangeArrows:true } },
  repeat:['left','right','up','down','less','more'],
} as const
