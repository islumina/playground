export const defaults = {
  keyboard: { rangeArrows:false },
  pad: { press:.5, release:.35, delay:400, interval:100 },
  pointer: { swipe:24, tap:16, longPress:380, radius:9 },
}
export type Settings = { [K in keyof typeof defaults]?: Partial<typeof defaults[K]> }
export type Point = { x:number, y:number }
