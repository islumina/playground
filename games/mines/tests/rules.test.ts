import { expect, test } from 'vitest'
import { record } from '../../../src/core/replay'
import { count, deduce, lay, levels, near, size, solve, spread, type Level } from '../rules'
import { advise, createSim, targets, type Input } from '../sim'
import { fit, project, site } from '../camera'
import { explain } from '../words'

const every = [0, 1, 2] as const satisfies Level[]

test('boards: right number of mines, a clear first opening, same seed same board', () => {
  for (const level of every) for (let seed = 0; seed < 40; seed++) {
    const first = seed * 29 % size, { mines } = lay(seed, level, first)
    expect(new Set(mines).size).toBe(levels[level].mines)
    for (const i of [first, ...near[first]!]) expect(mines).not.toContain(i)
    expect(lay(seed, level, first).mines).toEqual(mines)
  }
})

test('every step the solver takes is true on the real board, and it always finishes', () => {
  for (const level of every) for (let seed = 100; seed < 140; seed++) {
    const first = seed * 31 % size, mines = new Set(lay(seed, level, first).mines), open = new Set<number>(), known = new Set<number>()
    spread(mines, open, first)
    let pairs = 0
    while (open.size < size - mines.size) {
      const step = deduce(i => open.has(i) ? count(mines, i) : undefined, known, mines.size)
      expect(step, `level ${level} seed ${seed}`).toBeDefined()
      if (step!.rule !== 'one') pairs++
      for (const i of step!.cells) {
        expect(mines.has(i)).toBe(step!.mine)
        if (step!.mine) known.add(i); else spread(mines, open, i)
      }
    }
    if (level === 0) expect(solve(mines, first, false)).toBeDefined()
    else expect(pairs).toBeGreaterThan(0)
  }
})

test('a deduction holds on every board that shows the same clues', () => {
  // Brute force on a corner: all ways to place mines in the hidden cells that agree with the clues.
  for (let seed = 0; seed < 25; seed++) {
    const mines = new Set(lay(seed, 1, 52).mines), open = new Set(Array.from({ length: size }, (_, i) => i).filter(i => !mines.has(i)))
    const hidden = [...mines].slice(0, 7), extra = [...open].filter(i => near[i]!.some(j => hidden.includes(j))).slice(0, 7)
    for (const i of extra) open.delete(i)
    const known = new Set([...mines].filter(i => !hidden.includes(i))), unknown = [...hidden, ...extra]
    const step = deduce(i => open.has(i) ? count(mines, i) : undefined, known, mines.size)
    if (!step) continue
    for (let bits = 0; bits < 2 ** unknown.length; bits++) {
      const world = new Set([...known, ...unknown.filter((_, i) => bits >> i & 1)])
      if (world.size !== mines.size || ![...open].every(i => count(world, i) === count(mines, i))) continue
      for (const i of step.cells) expect(world.has(i)).toBe(step.mine)
    }
  }
})

test('tiles are at least 44 px both ways on small phones', () => {
  // The areas the page leaves for the board at 360 by 640, 667 by 375 and 390 by 844.
  for (const area of [{ x: 2, y: 46, width: 356, height: 492 }, { x: 4, y: 4, width: 502, height: 367 }, { x: 2, y: 52, width: 386, height: 670 }]) {
    const { scale, sideways } = fit(area), at = (i: number) => { const { x, y } = site(i, sideways); return project(x, y) }
    let least = Infinity
    for (let i = 0; i < size; i++) for (const j of near[i]!) least = Math.min(least, Math.max(Math.abs(at(i).x - at(j).x), Math.abs(at(i).y - at(j).y)) * scale)
    expect(least, JSON.stringify(area)).toBeGreaterThanOrEqual(44)
  }
})

test('hints alone finish a game, whatever flags are wrong', () => {
  for (const level of every) {
    const sim = createSim(7, level)
    sim.step({ type: 'open', cell: 40 })
    const safe = Array.from({ length: size }, (_, i) => i).filter(i => !sim.state().mines.includes(i) && !sim.state().open.includes(i))
    for (const cell of safe.slice(0, 3)) sim.step({ type: 'flag', cell })
    for (let guard = 0; sim.state().phase === 'playing' && guard < 400; guard++) {
      sim.step({ type: 'hint' })
      const { hint } = sim.state()
      for (const cell of hint!.cells) {
        if (hint!.mine) { sim.step({ type: 'flag', cell }); expect(sim.events()).toEqual(['flag']) } else {
          if (sim.state().flags.includes(cell)) sim.step({ type: 'flag', cell })
          if (!sim.state().open.includes(cell)) sim.step({ type: 'open', cell })
        }
      }
    }
    expect(sim.state()).toMatchObject({ phase: 'won', slips: 0 })
  }
})

test('a mine stops the game, shows what was provable, and can be taken back', () => {
  const sim = createSim(3, 1)
  sim.step({ type: 'open', cell: 52 })
  const mine = sim.state().mines[0]!, want = advise(sim.state())
  sim.step({ type: 'open', cell: mine })
  expect(sim.events()).toEqual(['mine'])
  expect(sim.state()).toMatchObject({ phase: 'hit', hit: mine, hint: want })
  expect(want).not.toBeNull()
  sim.step({ type: 'open', cell: 0 })
  expect(sim.events()).toEqual([])
  sim.step({ type: 'back' })
  expect(sim.state()).toMatchObject({ phase: 'playing', hit: null, slips: 1 })
  expect(sim.state().flags).toContain(mine)
})

test('a satisfied number opens the rest around it, a flag protects', () => {
  const sim = createSim(11, 0)
  sim.step({ type: 'open', cell: 52 })
  const mines = new Set(sim.state().mines)
  const cell = sim.state().open.find(i => count(mines, i) && near[i]!.some(j => !mines.has(j) && !sim.state().open.includes(j)))!
  expect(targets(sim.state(), cell)).toEqual([])
  for (const i of near[cell]!) if (mines.has(i)) sim.step({ type: 'flag', cell: i })
  expect(targets(sim.state(), cell).length).toBeGreaterThan(0)
  sim.step({ type: 'open', cell })
  for (const i of near[cell]!) expect(sim.state().open.includes(i)).toBe(!mines.has(i))
  sim.step({ type: 'open', cell: sim.state().flags[0]! })
  expect(sim.events()).toEqual([])
})

test('refuses bad input and replays exactly', () => {
  const sim = createSim(1)
  for (const input of [{ type: 'flag', cell: 3 }, { type: 'hint' }, { type: 'back' }, { type: 'open', cell: -1 }, { type: 'open', cell: size }, { type: 'open', cell: 1.5 }, { type: 'deal', seed: 1, level: 3 }]) {
    sim.step(input as Input)
    expect(sim.events(), JSON.stringify(input)).toEqual([])
  }
  const inputs: Input[] = [{ type: 'open', cell: 52 }, { type: 'hint' }, ...Array.from({ length: 30 }, (_, i): Input => ({ type: i % 3 ? 'open' : 'flag', cell: i * 17 % size }))]
  const tape = record(createSim(42, 2), inputs)
  expect(record(createSim(42, 2), inputs)).toEqual(tape)
  expect(record(createSim(43, 2), inputs).hash).not.toBe(tape.hash)
})

test('a hint says when a flag is in the way, and stays until the tile is open', () => {
  let found = 0
  for (let seed = 0; seed < 30; seed++) {
    const sim = createSim(seed, 0)
    sim.step({ type: 'open', cell: 38 })
    for (let guard = 0; sim.state().phase === 'playing' && guard < 60; guard++) {
      sim.step({ type: 'hint' })
      const { hint } = sim.state(), cell = hint!.cells[0]!
      if (hint!.mine) { for (const i of hint!.cells) sim.step({ type: 'flag', cell: i }); continue }
      expect(explain(sim.state())).not.toContain('flag')
      sim.step({ type: 'flag', cell })
      sim.step({ type: 'hint' })
      expect(explain(sim.state())).toContain(hint!.cells.length === 1 ? 'the marked tile is clear. Take its flag off first.' : 'Take the wrong flags off first.')
      sim.step({ type: 'flag', cell })
      expect(sim.state().hint!.cells).toContain(cell)
      sim.step({ type: 'open', cell })
      expect(sim.events()).not.toEqual([])
      found++
      break
    }
  }
  expect(found).toBeGreaterThan(20)
})

test('every sentence about a clue is true on the board', () => {
  const kinds = new Set<string>()
  for (const level of every) for (let seed = 0; seed < 60; seed++) {
    const sim = createSim(seed, level)
    sim.step({ type: 'open', cell: 38 })
    while (sim.state().phase === 'playing') {
      sim.step({ type: 'hint' })
      const b = sim.state(), hint = b.hint!, text = explain(b), mines = new Set(b.mines)
      const closed = hint.clues.length ? near[hint.clues[0]!]!.filter(i => !b.open.includes(i)) : []
      kinds.add(hint.rule + Number(hint.mine) + Math.min(1, hint.clues.length))
      if (text.includes('touches only')) expect(closed).toHaveLength(Number(/only (\d)/.exec(text)![1]))
      if (text.includes('has all its mines')) expect(closed.filter(i => b.flags.includes(i))).toHaveLength(count(mines, hint.clues[0]!))
      // A lit clue is always spoken of.
      expect(/the (two )?lit/i.test(text), text).toBe(hint.clues.length > 0)
      for (const cell of hint.cells) sim.step({ type: hint.mine ? 'flag' : 'open', cell })
    }
  }
  expect([...kinds]).toEqual(expect.arrayContaining(['one01', 'one11', 'pair01', 'pair11', 'count01', 'count00']))
})

test('after a slip the text says whether that very tile could be proven', () => {
  let own = 0, other = 0
  for (let seed = 0; seed < 12; seed++) {
    const start = createSim(seed, 1)
    start.step({ type: 'open', cell: 38 })
    for (const cell of start.state().mines) {
      const sim = createSim(seed, 1)
      sim.step({ type: 'open', cell: 38 }); sim.step({ type: 'open', cell })
      const b = sim.state(), text = explain(b)
      if (b.hint!.cells.includes(cell)) { own++; expect(text).toMatch(/^A mine, and it could be proven: /) } else { other++; expect(text).toMatch(/^A mine\. Another step could be proven: /) }
    }
  }
  expect(own).toBeGreaterThan(0); expect(other).toBeGreaterThan(0)
})
