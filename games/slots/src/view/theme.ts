import type { Container, Texture } from 'pixi.js'
import type { Clip } from '../platform/synth.ts'
import type { GameMath } from '../core/types.ts'
import type { Clock } from './clock.ts'
import type { Walker } from './show.ts'

export interface Place { x: number, y: number, scale: number, alpha: number }
/** Where the viewer's eye is, from -1 to 1 on both axes. Moves with the pointer or the slow idle drift. */
export interface Sway { x: number, y: number }

export interface Scenery {
  update(ms: number, sway: Sway): void
  /** Turns the lights: 0 is the plain game, 1 the feature. */
  mood(level: number): void
  /** Small counters that belong to the scene, such as the logs left under the kiln. */
  count?(left: number): void
  /** A row of the kiln has filled up. */
  row?(row: number, on: boolean): void
}

export interface Layers { back: Container, under: Container, tokens: Container, over: Container }

export interface Theme {
  name: { zh: string, en: string }
  /** Page colours: the text on the scene, the button, and the text on the button. */
  ink: string
  accent: string
  onAccent: string
  background: number
  backdrop: string
  /** Part of the backdrop, from 0 to 1, to keep in the middle of the board. */
  focus: { x: number, y: number }
  board: { width: number, height: number }
  /** Height on the board, from 0 to 1, that meets the focus of the backdrop. */
  horizon: number
  /** Least width of the backdrop, in board widths. */
  spread: number
  /** Symbols are only visible inside this part of the board. */
  window?: { x: number, y: number, width: number, height: number }
  spark: number
  symbols: readonly string[]
  /** Extra pictures by name. */
  extras?: Record<string, string>
  /** The longer side of a picture; scale changes that for single symbols, in symbol order. */
  token: { size: number, scale?: readonly number[], anchorY: number, shadow: number }
  motion: 'reel' | 'drop'
  /** Where a symbol stands. Rows between whole numbers are reels on the move; lift is height above the ground. */
  place(column: number, row: number, lift: number, sway: Sway): Place
  scenery(layers: Layers, textures: { backdrop: Texture, extras: Record<string, Texture> }, clock: Clock): Scenery
  /** The actor for games whose wild walks. */
  walker?(layers: Layers, extras: Record<string, Texture>, clock: Clock, math: GameMath): Walker & { update(sway: Sway): void }
  sounds: Record<SoundName, Clip>
}

export type SoundName = 'start' | 'stop' | 'small' | 'win' | 'big' | 'feature' | 'land' | 'miss' | 'tally'

/** One-point perspective: things shrink towards the eye point as they stand further back. */
export function project(x: number, y: number, z: number, eyeX: number, eyeY: number, distance: number) {
  const scale = distance / (distance + z)
  return { x: eyeX + (x - eyeX) * scale, y: eyeY + (y - eyeY) * scale, scale }
}
