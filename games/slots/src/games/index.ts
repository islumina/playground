import type { GameMath } from '../core/types.ts'
import type { Theme } from '../view/theme.ts'
import { maths, type GameName } from './math.ts'
import figures from './figures.json' with { type: 'json' }
import { theme as kiln } from './kiln/theme.ts'
import { facts as kilnFacts } from './kiln/facts.ts'
import { theme as orchard } from './orchard/theme.ts'
import { facts as orchardFacts } from './orchard/facts.ts'
import { theme as fox } from './fox/theme.ts'
import { facts as foxFacts } from './fox/facts.ts'

/** The numbers on the info page. `node games/slots/math/par.ts` writes them. All are exact but `back`, which comes from the simulation. */
export interface Figures { rtp: number, hit: number, back: number, feature: number }
/** Rules in a few short lines. */
export interface Facts { zh: string[], en: string[] }
export interface Game { math: GameMath, theme: Theme, facts: Facts, figures: Figures }

/** To add a game: its math, its theme and its rules. Nothing else needs to know about it. */
export const games: Record<GameName, Game> = {
  kiln: { math: maths.kiln, theme: kiln, facts: kilnFacts, figures: figures.kiln },
  orchard: { math: maths.orchard, theme: orchard, facts: orchardFacts, figures: figures.orchard },
  fox: { math: maths.fox, theme: fox, facts: foxFacts, figures: figures.fox },
}
export type { GameName }
