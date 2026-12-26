/** node games/slots/math/par.ts: works out every game and writes par and the figures the game page shows. */
import { readFileSync, writeFileSync } from 'node:fs'
import type { GameMath } from '../src/core/types.ts'
import { maths, type GameName } from '../src/games/math.ts'
import { solveHold } from './hold.ts'
import { capBound, solveTumble, type Tumbles } from './tumble.ts'
import { walkTail } from './walk-tail.ts'
import { solveWalk } from './walk.ts'

const here = (path: string) => new URL('../' + path, import.meta.url)
const read = (path: string) => JSON.parse(readFileSync(here(path), 'utf8'))
const percent = (x: number) => (x * 100).toFixed(6) + '%'
/** For upper bounds: adds a millionth for what the iteration and the last tumbles leave out, then rounds up, never down. */
const below = (x: number) => {
  const unit = 10 ** (Math.floor(Math.log10(x)) - 2)
  return `below ${(Math.ceil(x * (1 + 1e-6) / unit) * unit).toExponential(2)}`
}
const oneIn = (x: number) => `${x.toPrecision(5)} (1 in ${(1 / x).toFixed(1)})`
const names: Record<GameName, readonly string[]> = {
  kiln: ['cup', 'plate', 'bowl', 'bottle', 'teapot', 'jar', 'vase', 'kintsugi (wild)', 'ember'],
  orchard: ['cherry', 'plum', 'lemon', 'pear', 'apple', 'fig', 'peach', 'blossom (scatter)'],
  fox: ['cone', 'acorn', 'rowan', 'mushroom', 'feather', 'hare', 'owl', 'stag', 'fox (wild)'],
}

interface Sheet { rtp: number, hit: number, feature: number, rows: [string, string][] }

function kiln(): Sheet {
  const math = maths.kiln
  const r = solveHold(math)
  const most = math.lines.length * Math.max(...math.pays.flat()) + math.columns * math.rows * Math.max(...math.hold.values.map(v => v[0])) * math.hold.shelf + math.hold.full
  return { rtp: r.rtp, hit: r.hit, feature: r.trigger, rows: [
    ['Lines', percent(r.lines)], ['Hold round, all', percent(r.hold)], ['  of which full kiln prize', percent(r.full)], ['  of which doubled shelves', percent(r.shelf)],
    ['Hold round chance', oneIn(r.trigger)], ['Mean hold round pay', r.mean.toFixed(3) + ' bets'], ['Full kiln chance', oneIn(r.fullChance)],
    ['Cost of the cap', `0: no round can pay more than ${most / 100} bets`],
  ] }
}

function orchard(): Sheet {
  const math = maths.orchard
  const r = solveTumble(math, read('math/orchard-tumbles.json') as Tumbles)
  const tilt = read('math/orchard-tilt.json') as { theta: number, ends: number[][][] }
  const { bound } = capBound(math, tilt.theta, tilt.ends)
  return { rtp: r.rtp, hit: r.hit, feature: r.trigger, rows: [
    ['Paid spins', percent(r.base)], ['Free spins', percent(r.free)], ['Free spins chance', oneIn(r.trigger)],
    ['Mean free round pay', r.mean.toFixed(3) + ' bets'], ['Mean free spins per free round', r.spins.toFixed(3)],
    ['Cost of the cap', `${below(bound)} of the bet (exponential bound, theta ${tilt.theta})`],
  ] }
}

function fox(): Sheet {
  const r = solveWalk(maths.fox)
  const tail = walkTail(maths.fox)
  return { rtp: r.rtp, hit: r.hit, feature: r.trigger, rows: [
    ['Paid spins', percent(r.byTurn[0]!)], ...r.byTurn.slice(1, 5).map((x, i): [string, string] => [`Respin ${i + 1}, ×${maths.fox.ladder[i + 1]}`, percent(x)]),
    ['Later respins, ×5', percent(r.byTurn.slice(5).reduce((a, b) => a + b, 0))], ['Walk chance', oneIn(r.trigger)],
    ['Mean respins per walk', r.respins.toFixed(3)], ['Standard deviation, exact', tail.deviation.toFixed(4) + ' bets'],
    ['Largest single spin', tail.best + ' bets'], ['Cost of the cap', `${below(tail.bound)} of the bet (exponential bound, theta ${tail.theta.toFixed(4)})`],
  ] }
}

function layout(name: GameName, math: GameMath) {
  const list = names[name]
  const table = (head: string[], rows: (string | number)[][]) => [head, head.map(() => '---'), ...rows].map(row => `| ${row.join(' | ')} |`).join('\n')
  const bets = (pay: number) => String(pay / 100)
  if (math.kind === 'tumble') {
    const all = math.weights.reduce((a, b) => a + b, 0)
    return table(['Symbol', `Weight / ${all}`, ...math.tiers.map((t, i) => i + 1 < math.tiers.length ? `${t}-${math.tiers[i + 1]! - 1}` : `${t}+`)],
      math.weights.map((w, s) => [list[s]!, w, ...math.tiers.map((_, t) => math.pays[s] ? bets(math.pays[s][t]!) : '')])) +
      `\n\nPays in bets, any ${math.tiers[0]} or more on the ${math.columns}×${math.rows} grid. Tumble multipliers: ${math.ladder.join(', ')}. ` +
      `Free spins: ${math.free.need}+ scatters give ${math.free.spins}, ${math.free.again}+ during them give ${math.free.more} more, up to ${math.free.most}; the multiplier does not go back down between free spins.`
  }
  const counted = table(['Symbol', '3', '4', '5', ...math.strips.map((s, i) => `Reel ${i + 1} (${s.length})`)],
    list.map((symbol, s) => [symbol, ...[3, 4, 5].map(n => math.pays[s] ? bets(math.pays[s][n]!) : ''), ...math.strips.map(strip => strip.filter(x => x === s).length)]))
  const strips = math.strips.map((strip, i) => `${i + 1}: ${strip.join(' ')}`).join('\n')
  const extra = math.kind === 'hold'
    ? `Pays in bets per line, ${math.lines.length} lines. ${math.hold.need}+ embers start the hold round: ${math.hold.respins} respins, reset by each new ember, which lands on an empty cell with chance ${math.hold.land.join('/')}. ` +
      `Ember values in bets with weights: ${math.hold.values.map(([v, w]) => `${v / 100} (${w})`).join(', ')}. A full shelf pays ×${math.hold.shelf}, a full kiln adds ${math.hold.full / 100}. ` +
      `Lines, by row (0 at the top) on reels 1 to 5: ${math.lines.map(line => line.join('')).join(' ')}.`
    : `Pays in bets per way, times the number of ways. A fox covers its reel and counts once. Multipliers by spin of the walk: ${math.ladder.join(', ')}.`
  return `${counted}\n\n${extra}\n\nReel strips, by symbol number from 0, top to bottom:\n\n\`\`\`\n${strips}\n\`\`\``
}

const figures: Record<string, { rtp: number, hit: number, back: number, feature: number }> = {}
const solve = { kiln, orchard, fox }
for (const name of Object.keys(maths) as GameName[]) {
  const sheet = solve[name]()
  const seen = read(`par/simulation-${name}.json`)
  figures[name] = { rtp: sheet.rtp, hit: sheet.hit, back: seen.back, feature: sheet.feature }
  const rows: [string, string][] = [
    ['**Total RTP, exact**', `**${percent(sheet.rtp)}**`], ['Distance from 99%', ((sheet.rtp - 0.99) * 100).toExponential(2) + ' percentage points'],
    ['Hit rate, exact', oneIn(sheet.hit)], ...sheet.rows, ['Round limit', maths[name].cap / 100 + ' bets'],
  ]
  const error = seen.ci95 / 1.96
  rows.push(['Simulation', `${seen.rounds.toLocaleString('en-US')} rounds, seed ${seen.seed}, shipped engine`], ['Simulated RTP', `${percent(seen.rtp)} ± ${(seen.ci95 * 100).toFixed(4)} (95% CI), z = ${((seen.rtp - sheet.rtp) / error).toFixed(2)}`],
      ['Simulated hit rate', seen.hit.toPrecision(5)], ['Rounds that pay the bet back or more', oneIn(seen.back)], ['Standard deviation, simulated', seen.deviation.toFixed(3) + ' bets'],
      ['Volatility index (90%)', (seen.deviation * 1.645).toFixed(2)], ['Largest round seen', seen.most + ' bets'], ['Rounds that hit the limit', String(seen.capped)])
  writeFileSync(here(`par/${name}.md`), `# PAR sheet: ${name}\n\nWritten by \`node games/slots/math/par.ts\`. RTP includes every feature.\n\n| | |\n| --- | --- |\n${rows.map(row => `| ${row.join(' | ')} |`).join('\n')}\n\n${layout(name, maths[name])}\n`)
  console.log(name, rows.slice(0, 3).map(row => row.join(' ')).join(' | '))
}
writeFileSync(here('src/games/figures.json'), JSON.stringify(figures, null, 2) + '\n')
