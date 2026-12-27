export const lanes = ['D','F','J','K'] as const
const pick = (x: number) => lanes[Math.min(3, Math.floor((x+1)*2))]
export const bindings = {
  keys: { KeyD:'D', KeyF:'F', KeyJ:'J', KeyK:'K', Escape:'pause', Enter:'next', NumpadEnter:'next', KeyR:'restart' },
  gestures:{ press:pick },
  pad: { left:'D', down:'F', west:'J', south:'main', east:'K', start:'start' },
} as const
