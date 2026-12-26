import 'pixi.js/unsafe-eval'
import { Application } from 'pixi.js'

/** A Pixi canvas that fills its element. Nothing is drawn until the caller renders. */
export function createStage(canvas: HTMLCanvasElement, background: number) {
  const instance = new Application()
  let disposed = false
  let ready = false
  const destroy = () => instance.destroy(false, { children: true })
  const app = instance.init({
    canvas, background, preference: ['webgl'], antialias: true, autoStart: false,
    resolution: Math.min(devicePixelRatio, 2), width: canvas.clientWidth || 1, height: canvas.clientHeight || 1,
  }).then(() => {
    ready = true
    if (disposed) destroy()
    return instance
  })
  return { app, dispose() {
    if (!disposed && ready) destroy()
    disposed = true
  } }
}
