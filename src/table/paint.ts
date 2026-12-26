import { Texture, type Sprite } from 'pixi.js'

/** Fills an area with a picture, cutting what hangs over. `down` keeps that part of the height in place. */
export function cover(sprite: Sprite, width: number, height: number, across = .5, down = .5) {
  const { width: w, height: h } = sprite.texture, scale = Math.max(width / w, height / h)
  sprite.scale.set(scale)
  sprite.position.set((width - w * scale) * across, (height - h * scale) * down)
  return scale
}
/** A picture painted once with canvas calls. Destroy it with destroy(true). */
export function paint(width: number, height: number, draw: (pen: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  return Texture.from({ resource: canvas, autoGenerateMipmaps: true, scaleMode: 'linear' }, true)
}
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const clamp = (t: number) => Math.min(1, Math.max(0, t))
export const settle = (t: number) => 1 - (1 - t) ** 3
/** Repeatable noise from 0 to 1 for decoration. Results never depend on it. */
export const grain = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s) }
/** The place of a multiplier between 1.00 and 1000.00 on a scale where each doubling is the same step. */
export const along = (hundredths: number) => Math.log(hundredths / 100) / Math.log(1000)
