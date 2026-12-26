/** Slow (about 5 minutes per level): node math/orchard-tilt.ts <level>. Writes the part of the cap bound for that level. */
import { writeFileSync } from 'node:fs'
import { math } from '../src/games/orchard/math.ts'
import { runTumbles } from './tumble.ts'

const level = Number(process.argv[2])
if (!Number.isInteger(level) || level < 0 || level >= math.ladder.length) throw new RangeError('level 0 to ' + (math.ladder.length - 1))
const theta = 0.005
const { end } = runTumbles(math, { theta, level })
writeFileSync(new URL(`../artifacts/tilt-${level}.json`, import.meta.url), JSON.stringify({ theta, level, end }))
console.log(level, end.length, end.flat().reduce((a, b) => a + b, 0))
