export const bindings = {
  keys: { Space: 'go', Enter: 'go', NumpadEnter: 'go', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyF: 'swap', KeyM: 'mute' },
  pad: { south: 'go', up: 'up', down: 'down', left: 'left', right: 'right', west: 'swap', north: 'swap', select: 'mute', start: 'go' },
  repeat: ['up', 'down', 'left', 'right'],
  gestures: { swipe: { up: 'up', down: 'down' }, once: true },
} as const
