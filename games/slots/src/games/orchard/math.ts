import type { TumbleMath } from '../../core/types.ts'

export const math: TumbleMath = {
  kind: 'tumble',
  id: 1,
  columns: 6,
  rows: 5,
  cap: 500000,
  weights: [14, 14, 13, 12, 11, 10, 9, 2],
  tiers: [8, 10, 12],
  pays: [
    [10, 35, 100],
    [15, 45, 140],
    [20, 50, 200],
    [25, 70, 350],
    [45, 110, 450],
    [50, 190, 750],
    [100, 350, 1700],
  ],
  ladder: [1, 2, 3, 5, 8, 10],
  free: {
    need: 4,
    spins: 10,
    again: 3,
    more: 5,
    most: 30,
  },
}
