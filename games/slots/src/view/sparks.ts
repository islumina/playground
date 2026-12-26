import { createPool } from 'aipooljs'
import { Sprite, type Container, type Texture } from 'pixi.js'
import { createRng } from '../core/noise.ts'

export function createSparks(layer: Container, texture: Texture, colour: number) {
  const rng = createRng(7)
  const made: Sprite[] = []
  const pool = createPool({
    size: 160, onOverflow: 'null',
    create() {
      const dot = new Sprite(texture)
      dot.anchor.set(.5)
      dot.tint = colour
      dot.blendMode = 'add'
      made.push(dot)
      return { dot, dx: 0, dy: 0, life: 0 }
    },
    reset: spark => spark.dot.removeFromParent(),
  })
  const live = new Set<NonNullable<ReturnType<typeof pool.acquire>>>()
  return {
    burst(x: number, y: number, count: number) {
      for (let i = 0; i < count; i++) {
        const spark = pool.acquire()
        if (!spark) return
        spark.dot.position.set(x + (rng.next() - .5) * 90, y + (rng.next() - .5) * 60)
        spark.dot.scale.set(.05 + rng.next() * .07)
        spark.dx = (rng.next() - .5) * .16
        spark.dy = -.05 - rng.next() * .2
        spark.life = 1
        live.add(spark)
        layer.addChild(spark.dot)
      }
    },
    update(ms: number) {
      for (const spark of live) {
        spark.dot.x += spark.dx * ms
        spark.dot.y += spark.dy * ms
        spark.life -= ms / 1100
        spark.dot.alpha = Math.max(0, spark.life)
        if (spark.life <= 0) { live.delete(spark); pool.release(spark) }
      }
    },
    dispose() {
      pool.drain()
      pool.dispose()
      live.clear()
      for (const dot of made) dot.destroy()
    },
  }
}
