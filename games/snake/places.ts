export const places = ['meadow', 'city', 'space'] as const
export type Place = typeof places[number]
export function isPlace(value: unknown): value is Place {
  return places.some(p => p === value)
}

export const size = 20
export const cell = (x: number, y: number) => y * size + x
export const x = (p: number) => p % size
export const y = (p: number) => Math.floor(p / size)
export const wrap = (n: number) => (n + size) % size
export const cells = Array.from({ length:size * size }, (_, i) => i)
export const rocks: Record<Place, number[]> = {
  meadow: [],
  city: [84,104,124,85,86, 315,295,275,314,313, 304,284,264,305,306, 95,115,135,94,93],
  space: [205,214,110,310,147,252,247,152],
}
export const pairs = [[42,357], [57,342]] as const
export function partner(place: Place, p: number) {
  if (place === 'space') for (const [a,b] of pairs) {
    if (p === a) return b
    if (p === b) return a
  }
  return p
}
