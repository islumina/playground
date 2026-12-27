import type { Audio, PlayOptions, Sound } from 'aiaudiojs'
import type { Application, Container } from 'pixi.js'

export interface Note {
  frequency: number
  duration: number
  glide?: number
  start?: number
  gain?: number
  harmonics?: readonly number[]
  noise?: number
  noiseCutoff?: number
  attack?: number
  release?: number
}

export type Clip = readonly Note[]

export interface Platform {
  createStage(canvas: HTMLCanvasElement, options: {
    width: number, height: number, background: number
  }): { app: Promise<Application>, dispose(): void }
  synthWav(clip: Clip): Uint8Array
  createSound<N extends string>(options: { clips: Record<N, Clip>, storageKey: string }): {
    load(): Promise<{ loaded: N[], failed: { name: N, error: unknown }[] }>
    play(name: N, options?: PlayOptions): number | undefined
    sound(name: N): Sound | undefined
    audio: Audio
    readonly muted: boolean
    setMuted(value: boolean): void
    dispose(): void
  }
  createSparks(layer: Container, options?: {
    size?: number, colour?: number, rng?: () => number
  }): {
    burst(x: number, y: number, count: number): void
    update(dtMs: number): void
    dispose(): void
    readonly active: number
  }
}
