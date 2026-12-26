export const lanes = ['D','F','J','K'] as const
export const bindings = {
  keys: { KeyD:'D', KeyF:'F', KeyJ:'J', KeyK:'K', Escape:'pause', Enter:'next', NumpadEnter:'next', KeyR:'restart' },
  pad: { left:'D', down:'F', 'ls-left':'D', 'ls-down':'F', west:'J', south:'main', east:'K', start:'start' },
} as const
export const pick = (x: number) => lanes[Math.min(3, Math.floor((x+1)*2))]
