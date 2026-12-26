import { assign, createRuntime, setup } from 'aifsmjs'
import type { Sim } from '../../src/core/replay'
import { count, deduce, lay, levels, near, size, spread, type Level, type Step } from './rules'

export interface Board {
  seed: number
  level: Level
  /** Empty until the first tile is opened, because the board is laid around it. */
  mines: number[]
  open: number[]
  flags: number[]
  /** The mine that was just opened. */
  hit: number | null
  slips: number
  hints: number
  /** The step a hint, or a slip, points at. */
  hint: Step | null
}
export type Input =
  | { type: 'open', cell: number }
  | { type: 'flag', cell: number }
  | { type: 'hint' }
  | { type: 'back' }
  | { type: 'deal', seed: number, level: Level }
export type Cue = 'open' | 'flag' | 'unflag' | 'hint' | 'mine' | 'back' | 'won' | 'deal'

const blank = (seed: number, level: Level): Board =>
  ({ seed: seed >>> 0, level, mines: [], open: [], flags: [], hit: null, slips: 0, hints: 0, hint: null })
const cell = (i: unknown): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < size

/** What opening a tile, or the neighbours of a satisfied clue, would open. */
export function targets(b: Board, i: number): number[] {
  if (!cell(i) || b.flags.includes(i)) return []
  if (!b.open.includes(i)) return [i]
  const around = near[i]!, flagged = around.filter(j => b.flags.includes(j)).length
  return flagged && flagged === count(new Set(b.mines), i) ? around.filter(j => !b.open.includes(j) && !b.flags.includes(j)) : []
}

/** The next provable step, from the open tiles alone. Flags are not trusted: a mine is only skipped once proven and flagged. */
export function advise(b: Board): Step | null {
  const mines = new Set(b.mines), open = new Set(b.open), known = new Set<number>()
  if (!open.size) return null
  for (;;) {
    const step = deduce(i => open.has(i) ? count(mines, i) : undefined, known, mines.size)
    if (!step) return null
    if (!step.mine) return step
    const cells = step.cells.filter(i => !b.flags.includes(i))
    if (cells.length) return { ...step, cells }
    for (const i of step.cells) known.add(i)
  }
}

function open(b: Board, i: number): Board {
  const mines = b.mines.length ? b.mines : lay(b.seed, b.level, i).mines
  const set = new Set(mines), opened = new Set(b.open), wanted = targets(b, i), hit = wanted.find(j => set.has(j)) ?? null
  if (hit !== null) return { ...b, hit, hint: advise(b) }
  for (const j of wanted) spread(set, opened, j)
  return { ...b, mines, open: [...opened], flags: b.flags.filter(j => !opened.has(j)), hint: null }
}
const finished = (b: Board) => b.mines.length > 0 && b.open.length === size - b.mines.length
/** A slip is taken back by flagging the mine. */
const back = (b: Board): Board => ({ ...b, slips: b.slips + 1, flags: [...b.flags, b.hit!], hit: null })

const machine = setup<Board, Input>().defineMachine({
  id: 'mines',
  initial: 'playing',
  context: blank(0, 0),
  states: {
    playing: { on: {
      open: [
        { target: 'hit', guard: 'mine', actions: ['open'] },
        { target: 'won', guard: 'last', actions: ['open'] },
        { target: 'playing', guard: 'closed', actions: ['open'] },
      ],
      flag: { target: 'playing', guard: 'flag', actions: ['flag'] },
      hint: { target: 'playing', guard: 'hint', actions: ['hint'] },
      deal: { target: 'playing', guard: 'level', actions: ['deal'] },
    } },
    hit: { on: { back: { target: 'playing', actions: ['back'] }, deal: { target: 'playing', guard: 'level', actions: ['deal'] } } },
    won: { on: { deal: { target: 'playing', guard: 'level', actions: ['deal'] } } },
  },
})

export interface State extends Board { phase: string }

export function createSim(seed: number, level: Level = 0): Omit<Sim<Input, Cue>, 'state'> & { state(): State } {
  const runtime = createRuntime({ ...machine, context: blank(seed, level) }, {
    guards: {
      closed: ({ context, event }) => event.type === 'open' && targets(context, event.cell).length > 0,
      mine: ({ context, event }) => event.type === 'open' && targets(context, event.cell).some(i => context.mines.includes(i)),
      last: ({ context, event }) => event.type === 'open' && targets(context, event.cell).length > 0 && finished(open(context, event.cell)),
      flag: ({ context, event }) => event.type === 'flag' && cell(event.cell) && context.open.length > 0 && !context.open.includes(event.cell),
      hint: ({ context }) => context.open.length > 0 && !context.hint,
      level: ({ event }) => event.type === 'deal' && Object.hasOwn(levels, event.level),
    },
    actions: {
      open: assign(({ context, event }) => event.type === 'open' ? open(context, event.cell) : {}),
      flag: assign(({ context, event }) => {
        if (event.type !== 'flag') return {}
        const { flags, hint } = context, off = flags.includes(event.cell)
        // A hint that asks for a wrong flag to go stays until the tile is opened.
        return { flags: off ? flags.filter(i => i !== event.cell) : [...flags, event.cell], hint: off && hint && !hint.mine && hint.cells.includes(event.cell) ? hint : null }
      }),
      hint: assign(({ context }) => ({ hint: advise(context), hints: context.hints + 1 })),
      back: assign(({ context }) => back(context)),
      deal: assign(({ event }) => event.type === 'deal' ? blank(event.seed, event.level) : {}),
    },
  })
  let cues: Cue[] = []
  return {
    step(input) {
      const before = runtime.getSnapshot(), after = runtime.send(input)
      if (after === before) cues = []
      else if (input.type === 'flag') cues = [after.context.flags.includes(input.cell) ? 'flag' : 'unflag']
      else if (input.type === 'open') cues = [after.value === 'hit' ? 'mine' : after.value === 'won' ? 'won' : 'open']
      else cues = [input.type]
    },
    state() {
      const { value, context } = runtime.getSnapshot()
      return { phase: value, ...context }
    },
    events: () => cues,
    dispose: runtime.dispose,
  }
}
