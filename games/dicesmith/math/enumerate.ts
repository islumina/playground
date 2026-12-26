// node games/dicesmith/math/enumerate.ts: tries every way to put 1 to 18 on three six-sided dice and keeps the fair ones.
// Dice are interchangeable, so 18 is always on die 0 and the highest number not on die 0 is on die 1.
import { writeFileSync } from 'node:fs'

const left = [6, 6, 6], owner = new Array<number>(18).fill(0)
let all = 0
let pairs = 0
const firsts: number[] = [], orders: number[] = []
const pack = () => owner.reduce((sum, d, i) => sum + d * 3 ** i, 0)

function check() {
  all++
  // n: faces seen so far on each die, win: throws of two dice won, first: throws of all three won.
  const n = [0, 0, 0], win = [0, 0, 0], first = [0, 0, 0]
  for (const d of owner) {
    const a = n[(d + 1) % 3]!, b = n[(d + 2) % 3]!
    win[d]! += a; first[d]! += a * b; n[d]!++
  }
  const even = win[0] === 18 && win[1] === 18 && win[2] === 18
  if (even) pairs++
  if (first[0] !== 72 || first[1] !== 72) return
  firsts.push(pack())
  // Red first is 72 and red before blue 108, so yellow, red, blue is 36, and the same goes for the other five.
  if (even) orders.push(pack())
}
// From the highest number down, a die may only be started once the one before it has been.
function place(i: number, started: number) {
  if (i < 0) return check()
  for (let d = 0; d < 3 && d <= started; d++) if (left[d]) {
    left[d]!--; owner[i] = d
    place(i - 1, Math.max(started, d + 1))
    left[d]!++
  }
}
place(17, 0)
console.log(`${all} numberings up to renaming (${all * 6} in all): every pair even ${pairs} (${pairs * 6}), first place even ${firsts.length} (${firsts.length * 6}), every order even ${orders.length} (${orders.length * 6})`)
writeFileSync(new URL('fair.json', import.meta.url), JSON.stringify({ numberings: all, pairs, firsts, orders }) + '\n')
