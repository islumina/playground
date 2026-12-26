/**
 * node math/simulate.ts [rounds per game] [games]
 * Plays the shipped engine with the shipped random source, one stream per round, seed 42.
 * Writes par/simulation-<game>.json, which the PAR sheets quote.
 */
import { writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { createPlayer } from '../src/core/engine.ts'
import { createRng, seedFromHex } from '../src/core/rng.ts'
import { maths, type GameName } from '../src/games/math.ts'

const seed = '2a'.padStart(64, '0')
interface Tally { rounds: number, sum: number, square: number, hits: number, back: number, most: number, capped: number }

if (isMainThread) {
  const rounds = Number(process.argv[2] ?? 1e7)
  const names = (process.argv[3]?.split(',') ?? Object.keys(maths)) as GameName[]
  const lanes = Math.max(1, Math.min(6, availableParallelism() - 2))
  const result: Record<string, unknown> = {}
  for (const name of names) {
    const start = performance.now()
    const parts = await Promise.all(Array.from({ length: lanes }, (_, lane) => new Promise<Tally>((done, fail) => {
      const from = Math.floor(rounds * lane / lanes)
      const worker = new Worker(new URL(import.meta.url), { workerData: { name, from, to: Math.floor(rounds * (lane + 1) / lanes) } })
      worker.once('message', done)
      worker.once('error', fail)
    })))
    const all = parts.reduce((a, b) => ({
      rounds: a.rounds + b.rounds, sum: a.sum + b.sum, square: a.square + b.square, hits: a.hits + b.hits,
      back: a.back + b.back, most: Math.max(a.most, b.most), capped: a.capped + b.capped,
    }))
    const rtp = all.sum / all.rounds / 100
    const deviation = Math.sqrt(all.square / all.rounds / 1e4 - rtp * rtp)
    result[name] = {
      seed: 42, rounds: all.rounds, rtp, ci95: 1.96 * deviation / Math.sqrt(all.rounds), deviation,
      hit: all.hits / all.rounds, back: all.back / all.rounds, most: all.most / 100, capped: all.capped,
    }
    console.log(name, result[name], ((performance.now() - start) / 1000).toFixed(0) + ' s')
    writeFileSync(new URL(`../par/simulation-${name}.json`, import.meta.url), JSON.stringify(result[name], null, 2) + '\n')
  }
} else {
  const { name, from, to } = workerData as { name: GameName, from: number, to: number }
  const play = createPlayer(maths[name])
  const rng = createRng(seedFromHex(seed), maths[name].id)
  const tally: Tally = { rounds: to - from, sum: 0, square: 0, hits: 0, back: 0, most: 0, capped: 0 }
  for (let round = from; round < to; round++) {
    rng.select(round)
    const { pay, capped } = play(rng)
    tally.sum += pay
    tally.square += pay * pay
    if (pay) tally.hits++
    if (pay >= 100) tally.back++
    if (pay > tally.most) tally.most = pay
    if (capped) tally.capped++
  }
  parentPort!.postMessage(tally)
}
