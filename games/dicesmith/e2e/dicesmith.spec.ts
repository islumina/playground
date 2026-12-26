import { expect, test } from '@playwright/test'
import { record } from '../../../src/core/replay'
import { guard, issues, open, pixels, sizes, state, step, visits } from '../../../games/e2e/page'
import { advise, swap } from '../rules'
import { createSim, type Input, type State } from '../sim'

guard()
function solution(seed: number, mode: 0 | 1 | 2) {
  let { owners, par } = createSim(seed, mode).state()
  return Array.from({ length: par }, (): Input => { const [a, b] = advise(owners, mode)!; owners = [...swap(owners, a, b)]; return { type: 'swap', a, b } })
}

test('pointer: two taps swap, undo takes it back, a hint marks the pair', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page, 'dicesmith')
  const before = await state<State>(page)
  const box = (await page.locator('.bench').boundingBox())!, middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.click(middle.x, middle.y - 70)
  await page.mouse.click(middle.x, middle.y + 90)
  const after = await state<State>(page)
  expect(after.trail).toHaveLength(1)
  expect(after.owners).not.toEqual(before.owners)
  const undo = page.getByRole('button', { name: 'Undo' })
  if (after.phase !== 'fair') {
    await undo.click()
    expect((await state<State>(page)).owners).toEqual(before.owners)
    await expect(undo).toBeDisabled()
    await page.getByRole('button', { name: 'Hint' }).click()
    expect((await state<State>(page)).hint).toHaveLength(2)
  }
})

test('keyboard: walk to the hinted numbers and swap them', async ({ page }) => {
  await open(page, 'dicesmith')
  await page.keyboard.press('h')
  const { hint, owners } = await state<State>(page)
  await page.keyboard.press('ArrowRight')
  const rows = [0, 1].map(die => owners.flatMap((d, i) => d === die ? [i + 1] : []))
  let place = 0, row = 0
  for (const number of hint!) {
    const to = rows[owners[number - 1]!]!.indexOf(number), die = owners[number - 1]!
    while (row !== die) { await page.keyboard.press(die > row ? 'ArrowDown' : 'ArrowUp'); row += Math.sign(die - row) }
    while (place !== to) { await page.keyboard.press(to > place ? 'ArrowRight' : 'ArrowLeft'); place += Math.sign(to - place) }
    await page.keyboard.press(' ')
  }
  expect(await state<State>(page)).toMatchObject({ phase: 'fair', trail: [hint] })
  await expect(page.getByRole('status')).toHaveText('Fair in 1, the fewest possible')
  await page.keyboard.press(' ')
  expect(await state<State>(page)).toMatchObject({ phase: 'numbering', round: 1 })
})

test('a throw names who goes first, modes can be changed at any time', async ({ page }) => {
  await open(page, 'dicesmith')
  await page.getByRole('button', { name: 'Every order' }).click()
  await page.getByRole('button', { name: 'Throw' }).click()
  // The mode that is on already must not start over.
  await page.getByRole('button', { name: 'Every order' }).click()
  const { thrown, mode } = await state<State>(page)
  expect(mode).toBe(2)
  await expect(page.getByRole('status')).toHaveText(['Red', 'Blue', 'Yellow'][thrown.indexOf(Math.max(...thrown))] + ' goes first')
  await expect(page.getByRole('listitem')).toHaveCount(6)
})

test('a seed replays to the same hash as in Node, and to the same pixels', async ({ page }) => {
  const inputs: Input[] = [...solution(42, 1), { type: 'next' }, { type: 'hint' }, { type: 'throw' }], tape = record(createSim(42, 1), inputs), shots: string[] = []
  for (const seed of [42, 42, 43]) {
    await open(page, 'dicesmith', `seed=${seed}&mode=1&test=1`)
    await step(page, inputs)
    shots.push(await pixels(page))
    expect(await page.evaluate(() => window.__lab!.hash()) === tape.hash, 'seed ' + seed).toBe(seed === 42)
  }
  expect(shots[0] === shots[1]).toBe(true)
  expect(shots[0] === shots[2]).toBe(false)
})

for (const [width, height] of sizes) test(`fits ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height })
  const parts = 'main button,.scale,.meters li,.words'
  for (const mode of [0, 1, 2] as const) {
    await open(page, 'dicesmith', `seed=42&mode=${mode}&test=1`)
    await step(page, [{ type: 'throw' }])
    expect(await issues(page, parts)).toEqual([])
    expect(new Set(await page.locator('.modes button').evaluateAll(list => list.map(el => el.getBoundingClientRect().top + ' ' + el.clientHeight))).size).toBe(1)
    await page.screenshot({ path: `artifacts/dicesmith-${mode}-${width}x${height}.png` })
    await step(page, solution(42, mode))
    expect(await issues(page, parts)).toEqual([])
  }
})

test('leaving and returning ten times leaves nothing behind', async ({ page }) => {
  await visits(page, 'dicesmith', () => page.keyboard.press('t'))
})
