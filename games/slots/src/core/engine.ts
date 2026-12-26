import { createHold } from './hold.ts'
import { createRng, seedFromHex, type Rng } from './rng.ts'
import { createTumble } from './tumble.ts'
import type { GameMath, Round, Step } from './types.ts'
import { createWalk } from './walk.ts'

export function createPlayer(math: GameMath): (rng: Rng, steps?: Step[]) => { pay: number, capped: boolean } {
  switch (math.kind) {
    case 'tumble': return createTumble(math)
    case 'hold': return createHold(math)
    case 'walk': return createWalk(math)
  }
}

/** The same math, seed and round number always give the same round. */
export function playRound(math: GameMath, seed: string, round: number): Round {
  const steps: Step[] = []
  return { steps, ...createPlayer(math)(createRng(seedFromHex(seed), math.id, round), steps) }
}
