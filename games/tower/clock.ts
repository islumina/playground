import type { Input } from './sim'

// Four runner updates per game tick leave the remainder intact across speed changes.
export function clock(send: (input: Input) => void) {
  let quarter = 0
  return {
    update(speed: number) {
      quarter += speed
      if (quarter >= 4) {
        quarter -= 4
        send('tick')
      }
    },
    alpha(fraction: number, speed: number) {
      // After switching rate, interpolate over the actual interval between updates.
      return speed ? (quarter - quarter % speed + fraction * speed) / 4 : quarter / 4
    },
  }
}
