import { math as fox } from './fox/math.ts'
import { math as kiln } from './kiln/math.ts'
import { math as orchard } from './orchard/math.ts'

export const maths = { kiln, orchard, fox }
export type GameName = keyof typeof maths
