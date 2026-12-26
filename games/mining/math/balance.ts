// node games/mining/math/balance.ts [search]: how much each decision is worth, over fixed seeds.
import { writeFileSync } from 'node:fs'
import { createRng } from '../../../src/core/rng.ts'
import { reader, steady, work, type Policy } from '../foreman.ts'
import { crystals, days, plots } from '../rules.ts'

// Finds do not depend on choices, so all policies on a seed share one table.
const cache = new Map<number, Uint8Array>()
function finds(seed: number, day: number, plot: number, count: number) {
  let table = cache.get(seed)
  if (!table) {
    cache.set(seed, table = new Uint8Array(days * plots.length * 128))
    for (let d = 0; d < days; d++) for (let i = 0; i < plots.length; i++) crystals(seed, d, i, 127, table.subarray((d * plots.length + i) * 128))
  }
  return table[(day * plots.length + plot) * 128 + count]!
}
const play = (policy: Policy, n: number, from: number) => Array.from({ length: n }, (_, i) => work(from + i, policy, finds))
const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length
const ci95 = (list: number[]) => { const m = average(list); return 1.96 * Math.sqrt(average(list.map(x => (x - m) ** 2)) / list.length) }

if (process.argv[2] === 'search') {
  const plain = {
    first: ['middle'], payback: [0, .8, 1, 1.2, 1.5, 2], reserve: [0, 200, 400], stop: [15, 18, 21, 24, 27], sellAt: [60, 150, 180, 200, 210, 220, 240], late: [1, 2, 3],
    hold: ['never'], forge: [0, 3, 4, 5, 6, 7, 8], until: [10, 14, 18, 22, 26], crew: [0, 3, 5, 7, 9], odds: [0], drillFirst: [true, false],
  } satisfies { [K in keyof Policy]: Policy[K][] }
  const reading: { [K in keyof Policy]: Policy[K][] } = { ...plain, first: ['middle', 'test', 'near'], hold: ['never', 'always', 'weigh'], odds: [0, 50, 60, 65, 70, 75, 80, 90] }
  // Random policies first, then two settings at a time are changed in the best four.
  function search(options: { [K in keyof Policy]: Policy[K][] }) {
    const rng = createRng(12345), pick = <T>(list: T[]) => list[Math.floor(rng.next() * list.length)]!
    const random = () => Object.fromEntries(Object.entries(options).map(([k, list]) => [k, pick(list as unknown[])])) as unknown as Policy
    const score = (p: Policy) => average(play(p, 150, 100_000).map(s => s.credits)), keys = Object.keys(options) as (keyof Policy)[]
    const top = Array.from({ length: 120 }, random).map(p => ({ p, mean: score(p) }))
    for (let i = 0; i < 280; i++) {
      top.sort((a, b) => b.mean - a.mean)
      const other = random(), p = { ...top[i % 4]!.p, ...Object.fromEntries([pick(keys), pick(keys)].map(k => [k, other[k]])) }
      top.push({ p, mean: score(p) })
    }
    return top.sort((a, b) => b.mean - a.mean)[0]!.p
  }
  // Scored on seeds the search has not seen.
  const test = (p: Policy) => play(p, 1500, 900_000).map(s => s.credits)
  const show = (name: string, a: number[], b: number[]) => { const d = a.map((x, i) => x - b[i]!); console.log(name, Math.round(average(d)), '±', Math.round(ci95(d)), `ahead on ${Math.round(100 * d.filter(x => x > 0).length / d.length)}%`) }
  const [a, b] = [plain, reading].map(options => { const p = search(options); console.log(JSON.stringify(p), Math.round(average(test(p)))); return test(p) }) as [number[], number[]]
  show('reading against plain:', b, a)
  show('plain against the foreman:', a, test(steady))
  show('reading against the reader:', b, test(reader))
} else {
  const table: Record<string, object> = {}, n = 2000, foreman = play(steady, n, 1).map(s => s.credits)
  for (const [name, policy] of Object.entries<Policy>({
    'foreman': steady,
    'reads test drills, orders and odds': reader,
    'ignores drills, starts in the middle': { ...reader, first: 'middle' },
    'ignores orders': { ...reader, hold: 'never' },
    'keeps all ore for orders': { ...reader, hold: 'always' },
    'upgrades at any chance': { ...reader, odds: 0 },
    'upgrades only at 90% and up': { ...reader, odds: 90 },
    'never upgrades': { ...reader, forge: 0 },
    'sells every day': { ...reader, sellAt: 60 },
    'stops building on day 12': { ...reader, stop: 11 },
    'builds to the end': { ...reader, stop: 30, payback: 0 },
    'one rig, no upgrades': { ...reader, stop: 0, forge: 0 },
  })) {
    const seasons = play(policy, n, 1), worth = seasons.map(s => s.credits), sorted = [...worth].sort((a, b) => a - b)
    table[name] = {
      mean: Math.round(average(worth)), ci95: Math.round(ci95(worth)), p10: sorted[n / 10]!, p50: sorted[n / 2]!, p90: sorted[n * .9]!,
      ahead: Math.round(100 * worth.filter((x, i) => x > foreman[i]!).length / n), rigs: +average(seasons.map(s => s.rigs.length)).toFixed(1), level: +average(seasons.map(s => s.level)).toFixed(1),
    }
  }
  console.table(table)
  writeFileSync(new URL('balance.json', import.meta.url), JSON.stringify({ seeds: [1, n], foreman: steady, reader, table }, null, 1) + '\n')
}
