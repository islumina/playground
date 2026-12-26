export const levels = [
  { name: 'Coral Bay', goal: 3, length: 960, bends: [1,-1,1,1,-1,0] },
  { name: 'Pine Ridge', goal: 2, length: 1120, bends: [-1,-1,1,1,-1,1,0] },
  { name: 'Ember Peak', goal: 1, length: 1280, bends: [1,-1,-1,1,-1,1,1,0] },
]

export function bend(stage: number, z: number) {
  const section = Math.floor(z / 160)
  return z % 160 < 46 ? 0 : (levels[stage]!.bends[section] ?? 0) * (stage ? 5 : 4)
}
