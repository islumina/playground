import type { Coin, GameMath, Round, Step, Win } from '../core/types.ts'
import type { Board } from './board.ts'
import type { Clock } from './clock.ts'
import type { Scenery, SoundName, Theme } from './theme.ts'

export type ShowEvents = {
  sound: { name: SoundName, rate?: number }
  /** Hundredths of the bet shown so far in this round. */
  won: number
  multiplier: number
  /** Free spins left, or null outside them. */
  free: number | null
  burst: { x: number, y: number, count: number }
}

export interface Walker {
  /** Puts the walking wild on the given reels, or moves it there. */
  go(columns: readonly number[], landed: readonly number[]): Promise<void>
  leave(): void
}

/** Plays the finished round step by step. It reads the steps and never decides anything. */
export function createShow(options: {
  math: GameMath, theme: Theme, board: Board, clock: Clock, scenery: Scenery, walker: Walker | null
  emit: <K extends keyof ShowEvents>(type: K, payload: ShowEvents[K]) => void
  amount: (hundredths: number) => string
}) {
  const { math, theme, board, clock, scenery, walker, emit, amount } = options
  const { rows, columns } = math
  let total = 0
  const say = (name: SoundName, rate = 1) => emit('sound', { name, rate })

  async function count(pay: number, length: number) {
    const from = total
    total += pay
    await clock.tween(length, t => emit('won', Math.round((from + pay * t) / 5) * 5))
    emit('won', total)
  }

  async function wins(found: readonly Win[], pay: number) {
    if (!pay) return
    // A win smaller than the bet is still a loss for the round, so it stays quiet.
    const loud = pay >= 100
    say(pay >= 1000 ? 'big' : loud ? 'win' : 'small')
    const cells = new Set(found.flatMap(win => win.cells))
    if (loud) for (const cell of cells) { const p = board.position(cell); emit('burst', { x: p.x, y: p.y - theme.token.size * p.scale * .4, count: pay >= 1000 ? 5 : 2 }) }
    await Promise.all([board.pulse(cells, loud ? 850 : 520), count(pay, loud ? 700 : 300)])
    board.bright()
  }

  async function spin(step: Extract<Step, { type: 'spin' }>) {
    emit('multiplier', step.multiplier)
    say('start')
    if (theme.motion === 'reel' && math.kind !== 'tumble') {
      // Every reel takes the same time in every round. What it will show never changes the pace.
      const quick = step.held > 0
      const held = Array.from({ length: columns }, (_, column) => column).filter(column => step.held >> column & 1)
      const moving = walker?.go(held, [])
      await Promise.all(math.strips.map(async (strip, column) => {
        const stop = step.stops?.[column] ?? -1
        if (stop < 0) return
        await board.reel(column, strip, stop, (quick ? 9 : 14) + column * 4, (quick ? 520 : 780) + column * 210)
        say('stop', 1 + column * .04)
      }))
      await moving
    } else {
      const all = Array.from({ length: columns }, (_, column) => column)
      if (board.token(0)) await Promise.all(all.map(column => clock.wait(column * 35).then(() =>
        board.fade(Array.from({ length: rows }, (_, row) => column * rows + row), 160))))
      await Promise.all(all.map(column => board.fall(column,
        step.grid.slice(column * rows, (column + 1) * rows).map((symbol, row) => [row, symbol] as const), column * 70,
        () => say('land', 1 + column * .03))))
    }
  }

  async function tumble(step: Extract<Step, { type: 'tumble' }>) {
    const gone = new Set(step.removed)
    await board.leave(step.removed, (x, y) => emit('burst', { x, y, count: 1 }))
    // The settling that pays nothing would show a multiplier that no win used.
    if (step.pay) emit('multiplier', step.multiplier)
    await Promise.all(Array.from({ length: columns }, async (_, column) => {
      const moves: [number, number][] = []
      let to = column * rows + rows - 1
      for (let from = to; from >= column * rows; from--) if (!gone.has(from)) moves.push([from, to--])
      const fresh: [number, number][] = []
      for (; to >= column * rows; to--) fresh.push([to % rows, step.grid[to]!])
      if (!fresh.length) return
      await board.slide(moves.filter(([a, b]) => a !== b))
      await board.fall(column, fresh, 0, () => say('land', 1 + column * .03))
    }))
  }

  async function hold(steps: readonly Step[], from: number) {
    if (math.kind !== 'hold') return from
    const values = new Map<number, number>()
    const light = (coins: readonly Coin[]) => coins.forEach(({ cell, value }) => {
      values.set(cell, value)
      board.light(cell, math.coin, amount(value))
    })
    const start = steps[from] as Extract<Step, { type: 'hold' }>
    say('feature')
    const cold = Array.from({ length: columns * rows }, (_, cell) => cell).filter(cell => !start.coins.some(coin => coin.cell === cell))
    await Promise.all([board.fade(cold, 500), clock.tween(900, t => scenery.mood(t))])
    light(start.coins)
    scenery.count?.(start.left)
    await Promise.all(start.coins.map(({ cell }) => board.hop(cell)))
    await clock.wait(400)
    const doubled = new Set<number>()
    /** Lights every shelf that has filled up since the last call and doubles what its pots show. */
    const fill = async () => {
      const full = Array.from({ length: rows }, (_, row) => row).filter(row =>
        !doubled.has(row) && Array.from({ length: columns }, (_, column) => column * rows + row).every(cell => values.has(cell)))
      if (!full.length) return
      for (const row of full) {
        doubled.add(row)
        scenery.row?.(row, true)
        for (let column = 0; column < columns; column++) {
          const cell = column * rows + row
          board.relabel(cell, amount(values.get(cell)! * math.hold.shelf))
        }
      }
      say('win')
      await clock.wait(500)
    }
    await fill()
    let at = from + 1
    for (; steps[at]?.type === 'respin'; at++) {
      const step = steps[at] as Extract<Step, { type: 'respin' }>
      scenery.count?.(step.left)
      say('start')
      await clock.wait(480)
      if (!step.coins.length) { say('miss'); await clock.wait(260); continue }
      for (const coin of step.coins) {
        light([coin])
        const place = board.position(coin.cell)
        emit('burst', { x: place.x, y: place.y - 60, count: 6 })
        say('land', 1 + values.size * .03)
        await board.hop(coin.cell, 40)
      }
      await fill()
    }
    const last = steps[at] as Extract<Step, { type: 'hold-end' }>
    await clock.wait(350)
    for (const [cell, value] of [...values].sort((a, b) => a[0] - b[0])) {
      say('tally', 1 + (cell % 12) * .03)
      await Promise.all([board.hop(cell), count(value * (doubled.has(cell % rows) ? math.hold.shelf : 1), 170)])
    }
    if (last.full) {
      say('big')
      for (const cell of values.keys()) { const p = board.position(cell); emit('burst', { x: p.x, y: p.y - 60, count: 8 }) }
      await count(math.hold.full, 1600)
    }
    await clock.wait(700)
    for (let row = 0; row < rows; row++) scenery.row?.(row, false)
    scenery.count?.(-1)
    await clock.tween(500, t => scenery.mood(1 - t))
    return at
  }

  return async (round: Round) => {
    const { steps } = round
    total = 0
    emit('won', 0)
    emit('free', null)
    walker?.leave()
    let left: number | null = null
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]!
      switch (step.type) {
        case 'spin': {
          if (math.kind === 'tumble' && step.free) { left = step.free - 1; emit('free', left) }
          await spin(step)
          if (walker && math.kind === 'walk') {
            const all = Array.from({ length: columns }, (_, column) => column)
            const landed = all.filter(column => !(step.held >> column & 1) && step.grid.slice(column * rows, (column + 1) * rows).includes(math.wild))
            const held = all.filter(column => step.held >> column & 1)
            if (landed.length) {
              say('feature')
              const under = landed.flatMap(column => Array.from({ length: rows }, (_, row) => column * rows + row))
              await Promise.all([board.fade(under, 260), walker.go([...held, ...landed].sort((a, b) => a - b), landed)])
              scenery.mood(1)
            }
          }
          await wins(step.wins, step.pay)
          break
        }
        case 'tumble':
          await tumble(step)
          await wins(step.wins, step.pay)
          break
        case 'free':
          say('feature')
          await Promise.all(step.cells.map(cell => board.hop(cell, 60)))
          if (left === null) await clock.tween(700, t => scenery.mood(t))
          left = step.total - (steps.slice(0, i).filter(s => s.type === 'spin').length - 1)
          emit('free', left)
          await clock.wait(500)
          break
        case 'hold':
          i = await hold(steps, i)
          break
        case 'respin':
        case 'hold-end':
          break
      }
    }
    if (left !== null || (walker && steps.length > 1)) await clock.tween(400, t => scenery.mood(1 - t))
    emit('free', null)
    emit('multiplier', 1)
    emit('won', round.pay)
  }
}
