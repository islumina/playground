/**
 * Amounts are integers in hundredths of the bet: 100 is one bet back. A grid is column by column,
 * top row first: cell = column * rows + row.
 */
export interface Win {
  symbol: number
  count: number
  cells: number[]
  pay: number
}

export interface Coin {
  cell: number
  value: number
}

/** Everything a round shows, in order. The amounts are final before the first picture is drawn. */
export type Step =
  | { type: 'spin', grid: number[], stops: number[] | null, held: number, free: number, multiplier: number, wins: Win[], pay: number }
  | { type: 'tumble', removed: number[], grid: number[], multiplier: number, wins: Win[], pay: number }
  | { type: 'free', spins: number, total: number, cells: number[] }
  | { type: 'hold', coins: Coin[], left: number }
  | { type: 'respin', coins: Coin[], left: number, shelves: number[] }
  | { type: 'hold-end', pay: number, full: boolean }

export interface Round {
  steps: Step[]
  /** Hundredths of the bet. */
  pay: number
  capped: boolean
}

interface Common {
  /** Stream id for the random source. Never reuse one. */
  id: number
  columns: number
  rows: number
  /** Most a round can pay, in hundredths of the bet. */
  cap: number
}

/** Symbols pay by how many are anywhere on the grid; paid symbols leave and new ones fall in. */
export interface TumbleMath extends Common {
  kind: 'tumble'
  /** Integer weight per symbol. The last symbol is the scatter. */
  weights: readonly number[]
  /** Smallest count for each pay tier. */
  tiers: readonly number[]
  /** pays[symbol][tier] */
  pays: readonly (readonly number[])[]
  /** Multiplier for the first, second, ... paying tumble. The last one repeats. */
  ladder: readonly number[]
  free: { need: number, spins: number, again: number, more: number, most: number }
}

/** Paylines, plus a hold-and-respin round on independent cells. */
export interface HoldMath extends Common {
  kind: 'hold'
  strips: readonly (readonly number[])[]
  /** Row per column for each line. */
  lines: readonly (readonly number[])[]
  /** pays[symbol][count], per line. */
  pays: readonly (readonly number[])[]
  wild: number
  coin: number
  hold: {
    need: number
    respins: number
    /** A coin lands on an empty cell with chance land[0] / land[1]. */
    land: readonly [number, number]
    /** [value, weight] */
    values: readonly (readonly [number, number])[]
    /** A full row pays its coins this many times. */
    shelf: number
    /** Added when every cell is full. */
    full: number
  }
}

/** All ways pay left to right. A wild covers its reel, counts once for every symbol, then walks one reel left on each free respin. */
export interface WalkMath extends Common {
  kind: 'walk'
  strips: readonly (readonly number[])[]
  /** pays[symbol][count], per way. */
  pays: readonly (readonly number[])[]
  wild: number
  /** Multiplier for the paid spin, first respin, ... The last one repeats. */
  ladder: readonly number[]
}

export type GameMath = TumbleMath | HoldMath | WalkMath
