// The five signs, drawn in a box of 100 by 100 around the middle. The wheel and the buttons share them.
export const colours = ['#e0a43a', '#a8b1af', '#4c7596', '#7f9a83', '#f7f4eb'] as const
export const inks = ['#6b3f12', '#3d484d', '#eef2f0', '#22352d', '#3f6484'] as const
const cloud = 'M-30 18C-44 18 -48 -2 -32 -6C-32 -26 -6 -32 2 -16C14 -26 32 -14 28 0C44 0 46 18 30 18Z'
export const signs: readonly { path: string, fill: boolean }[] = [
  { fill: false, path: 'M17 0A17 17 0 1 1 -17 0A17 17 0 1 1 17 0M0 -28V-40M0 28V40M-28 0H-40M28 0H40M-20 -20L-28 -28M20 -20L28 -28M-20 20L-28 28M20 20L28 28' },
  { fill: true, path: cloud },
  { fill: false, path: 'M-30 4C-44 4 -46 -14 -32 -18C-30 -36 -6 -40 2 -26C14 -36 32 -26 28 -12C44 -12 44 4 30 4ZM-20 18L-26 34M2 18L-4 34M24 18L18 34' },
  { fill: false, path: 'M-40 -10H14C30 -10 30 -34 14 -34C6 -34 2 -28 4 -22M-40 6H30C46 6 46 30 30 30C22 30 18 24 20 18M-40 22H0' },
  { fill: false, path: 'M0 -40V40M-35 -20L35 20M-35 20L35 -20M-10 -36L0 -27L10 -36M-10 36L0 27L10 36M-36 -9L-24 -13L-27 -26M36 9L24 13L27 26M-36 9L-24 13L-27 26M36 -9L24 -13L27 -26' },
]
