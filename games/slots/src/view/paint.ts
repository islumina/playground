import { Texture } from 'pixi.js'
import { createRng } from '../core/noise.ts'

function canvas(width: number, height: number) {
  const element = document.createElement('canvas')
  element.width = width
  element.height = height
  return [element, element.getContext('2d')!] as const
}

/** A soft round light. */
export function softLight(inner = 'rgba(255,190,110,.9)', outer = 'rgba(255,90,10,0)') {
  const [element, ink] = canvas(256, 256)
  const shade = ink.createRadialGradient(128, 128, 0, 128, 128, 128)
  shade.addColorStop(0, inner)
  shade.addColorStop(1, outer)
  ink.fillStyle = shade
  ink.fillRect(0, 0, 256, 256)
  return Texture.from(element)
}

/** Grain that runs along the x axis for wood, or in all directions for stone. */
export function grain(width: number, height: number, base: readonly [number, number, number], stretch: number, seed: number, depth = 34) {
  const [element, ink] = canvas(width, height)
  const rng = createRng(seed)
  const layers = [4, 9, 23].map(cells => {
    const columns = Math.max(2, Math.ceil(cells / stretch)) + 1
    return { columns, rows: cells + 1, values: Float32Array.from({ length: columns * (cells + 1) }, () => rng.next() - .5) }
  })
  const image = ink.createImageData(width, height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let sum = (rng.next() - .5) * .35
    layers.forEach(({ columns, rows, values }, i) => {
      const u = x / width * (columns - 1.001), v = y / height * (rows - 1.001)
      const a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b
      const top = values[b * columns + a]! * (1 - s) + values[b * columns + a + 1]! * s
      const low = values[(b + 1) * columns + a]! * (1 - s) + values[(b + 1) * columns + a + 1]! * s
      sum += (top * (1 - t) + low * t) / (i + 1)
    })
    const at = (y * width + x) * 4
    for (let c = 0; c < 3; c++) image.data[at + c] = Math.max(0, Math.min(255, base[c]! + sum * depth))
    image.data[at + 3] = 255
  }
  ink.putImageData(image, 0, 0)
  return Texture.from(element)
}
