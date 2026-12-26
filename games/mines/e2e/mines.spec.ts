import { expect, test, type Page } from '@playwright/test'
import { record } from '../../../src/core/replay'
import { guard, issues, open, pixels, sizes, state, step, visits } from '../../../games/e2e/page'
import { fit, project, site } from '../camera'
import { count, near, size } from '../rules'
import { createSim, type Input, type State } from '../sim'

guard()
/** Inputs that finish a board by following the hints. */
function solution(seed: number, level: 0 | 1 | 2) {
  const sim = createSim(seed, level), inputs: Input[] = []
  const send = (input: Input) => { sim.step(input); if (sim.events().length) inputs.push(input) }
  send({ type: 'open', cell: 38 })
  while (sim.state().phase === 'playing') {
    send({ type: 'hint' })
    const { cells, mine } = sim.state().hint!
    for (const cell of cells) send(mine ? { type: 'flag', cell } : { type: 'open', cell })
  }
  return inputs
}
const area = (page: Page) => page.locator('.board').boundingBox().then(box => box!)
/** Presses the middle of a cell. */
async function press(page: Page, cell: number, hold = 0) {
  const to = fit(await area(page)), { x, y } = site(cell, to.sideways), at = project(x, y)
  await page.mouse.move(to.x + at.x * to.scale, to.y + at.y * to.scale)
  await page.mouse.down()
  if (hold) await page.waitForTimeout(hold)
  await page.mouse.up()
}

test('touch: a tap opens, a long press flags, the switch turns taps into flags', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 'mines')
  await press(page, 38)
  const s = await state<State>(page)
  expect(s.open).toContain(38)
  expect(s.mines).toHaveLength(9)
  const [a, b] = s.mines.filter(i => !s.open.includes(i))
  await press(page, a!, 500)
  expect((await state<State>(page)).flags).toEqual([a])
  await page.getByRole('button', { name: 'Tap places flags' }).click()
  await press(page, b!)
  expect((await state<State>(page)).flags).toEqual([a, b])
  await press(page, a!)
  expect((await state<State>(page)).flags).toEqual([b])
})

test('keyboard: open, hint, flag', async ({ page }) => {
  await open(page, 'mines', 'seed=42&level=1')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press(' ')
  expect((await state<State>(page)).open.length).toBeGreaterThan(8)
  await page.keyboard.press('h')
  expect((await state<State>(page)).hint).not.toBeNull()
  await expect(page.getByRole('status')).toContainText('the marked tile')
})

test('opening a mine explains what was provable, and can be taken back', async ({ page }) => {
  await open(page, 'mines', 'seed=42&test=1')
  await step(page, [{ type: 'open', cell: 38 }])
  await step(page, [{ type: 'open', cell: (await state<State>(page)).mines[0] }])
  await expect(page.getByRole('status')).toContainText('could be proven: ')
  await page.getByRole('button', { name: 'Take it back' }).click()
  expect(await state<State>(page)).toMatchObject({ phase: 'playing', slips: 1 })
})

test('a finished board says so and deals the next one', async ({ page }) => {
  await open(page, 'mines', 'seed=5&level=2&test=1')
  await step(page, solution(5, 2))
  const s = await state<State>(page)
  expect(s.phase).toBe('won')
  expect(s.open).toHaveLength(size - s.mines.length)
  await expect(page.getByRole('status')).toContainText('Solved in 0:00')
  await page.getByRole('button', { name: 'New board' }).click()
  expect(await state<State>(page)).toMatchObject({ phase: 'playing', seed: 6, level: 2, open: [] })
})

test('choosing the level that is already on keeps the board', async ({ page }) => {
  await open(page, 'mines', 'seed=42&level=2&test=1')
  await step(page, [{ type: 'open', cell: 38 }])
  const before = await state<State>(page)
  await page.getByRole('button', { name: 'Hard' }).click()
  expect(await state<State>(page)).toEqual(before)
  await page.getByRole('button', { name: 'Easy' }).click()
  expect(await state<State>(page)).toMatchObject({ level: 0, open: [] })
})

test('a satisfied number opens its neighbours', async ({ page }) => {
  await open(page, 'mines', 'seed=11&test=1')
  await step(page, [{ type: 'open', cell: 38 }])
  const s = await state<State>(page), mines = new Set(s.mines)
  const cell = s.open.find(i => count(mines, i) && near[i]!.some(j => !mines.has(j) && !s.open.includes(j)))!
  await step(page, [...near[cell]!.filter(i => mines.has(i)).map(i => ({ type: 'flag', cell: i })), { type: 'open', cell }])
  expect((await state<State>(page)).open.length).toBeGreaterThan(s.open.length)
})

test('a seed replays to the same hash as in Node, and to the same pixels', async ({ page }) => {
  const inputs = solution(42, 1), tape = record(createSim(42, 1), inputs), shots: string[] = []
  for (const seed of [42, 42, 43]) {
    await open(page, 'mines', `seed=${seed}&level=1&test=1`)
    await step(page, inputs.slice(0, 20))
    shots.push(await pixels(page))
    await step(page, inputs.slice(20))
    expect(await page.evaluate(() => window.__lab!.hash()) === tape.hash, 'seed ' + seed).toBe(seed === 42)
  }
  expect(shots[0] === shots[1]).toBe(true)
  expect(shots[0] === shots[2]).toBe(false)
})

for (const [width, height] of sizes) test(`fits ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height })
  await open(page, 'mines', 'seed=42&level=1&test=1')
  const parts = 'main button,.words,.row p', inputs = solution(42, 1)
  // Neighbouring tiles are at least 44 px apart, across and down.
  const to = fit(await area(page)), at = (i: number) => { const { x, y } = site(i, to.sideways); return project(x, y) }
  for (let i = 0; i < size; i++) for (const j of near[i]!) expect(Math.max(Math.abs(at(i).x - at(j).x), Math.abs(at(i).y - at(j).y)) * to.scale).toBeGreaterThanOrEqual(44)
  expect(await issues(page, parts)).toEqual([])
  await step(page, inputs.slice(0, inputs.findLastIndex(i => i.type === 'hint') + 1))
  expect(await issues(page, parts)).toEqual([])
  await page.screenshot({ path: `artifacts/mines-${width}x${height}.png` })
  await step(page, inputs)
  expect(await issues(page, parts)).toEqual([])
})

test('leaving and returning ten times leaves nothing behind', async ({ page }) => {
  await visits(page, 'mines', async () => { await page.keyboard.press('ArrowLeft'); await page.keyboard.press(' ') })
})
