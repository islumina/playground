import { createRuntime, setup } from 'aifsmjs'
import { levels } from './levels'

export const directions = ['up', 'right', 'down', 'left'] as const
export type Direction = typeof directions[number]
export type Input = Direction | 'undo' | 'redo' | 'restart' | 'next'
type Cue = 'walk' | 'push' | 'clear' | 'reset' | 'start'
export function offset(dir: Direction, width: number) {
  return { up: -width, right: 1, down: width, left: -1 }[dir]
}

const flow = setup<{}, { type: 'play' | 'clear' | 'finish' }>().defineMachine({
  id: 'warehouse', initial: 'title', context: {},
  states: {
    title: { on: { play: { target: 'playing' } } },
    playing: { on: { clear: { target: 'cleared' }, finish: { target: 'finished' } } },
    cleared: { on: { play: { target: 'playing' } } },
    finished: { on: { play: { target: 'playing' } } },
  },
})

function initial(index: number) {
  const { player, crates } = levels[index]!
  return { player, crates: [...crates], facing: 'right' as Direction, moves: 0, pushes: 0 }
}

export function createSim(start = 0) {
  const machine = createRuntime(flow, {})
  const events: Cue[] = []
  let level = start
  let board = initial(level)
  const past: typeof board[] = []
  const future: typeof board[] = []
  const phase = () => machine.getSnapshot().value

  function step(input: Input) {
    if (input === 'next') {
      if (phase() === 'playing') return
      if (phase() !== 'title') level = (level + 1) % levels.length
      past.length = future.length = 0
      board = initial(level)
      machine.send({ type: 'play' })
      events.push('start')
      return
    }
    if (phase() === 'title') return
    const room = levels[level]!
    if (input === 'undo' || input === 'redo') {
      const target = (input === 'undo' ? past : future).pop()
      if (!target) return
      const other = input === 'undo' ? future : past
      other.push(board)
      board = target
      events.push('reset')
    } else if (input === 'restart') {
      past.push(board)
      future.length = 0
      board = initial(level)
      events.push('reset')
    } else {
      if (phase() !== 'playing') return
      const d = offset(input, room.width)
      const player = board.player + d
      const push = board.crates.includes(player)
      if (room.tiles[player] === '#' || (push &&
        (room.tiles[player + d] === '#' || board.crates.includes(player + d)))) return
      past.push(board)
      future.length = 0
      board = {
        player, facing: input, moves: board.moves + 1, pushes: board.pushes + Number(push),
        crates: push ? board.crates.map(c => c === player ? c + d : c) : board.crates,
      }
      events.push(push ? 'push' : 'walk')
    }
    if (board.crates.every(c => room.goals.includes(c))) {
      machine.send({ type: level === levels.length - 1 ? 'finish' : 'clear' })
      events.push('clear')
    } else if (phase() !== 'playing') machine.send({ type: 'play' })
  }
  return {
    step,
    state: () => ({ level, phase: phase(), ...board, crates: [...board.crates] }),
    events: () => events.splice(0),
    dispose: () => machine.dispose(),
  }
}
export type State = ReturnType<ReturnType<typeof createSim>['state']>
