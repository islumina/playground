import { hash } from '../../src/core/hash'
import { createSim, isInput, type Input } from './sim'

export function session() {
  const live = createSim()
  const best = new Map<number, { tape: Input[], hash: string }>()
  let ghost: ReturnType<typeof createSim> | undefined
  let record: Input[] = []
  let replay: ReturnType<typeof best.get>
  function step(input: unknown) {
    if (!isInput(input)) return
    const before = live.phase()
    live.step(input)
    if (input === 'start' && before !== 'countdown' && live.phase() === 'countdown') {
      const stage = live.state().stage
      ghost?.dispose()
      replay = best.get(stage)
      ghost = replay && createSim(stage)
      record = []
    } else if (input === 'start' || before !== 'countdown' && before !== 'racing') return
    const next = replay?.tape[record.length]
    if (next !== undefined && ghost) {
      ghost.step(next)
      if (record.length + 1 === replay?.tape.length && hash(ghost.state()) !== replay.hash) throw Error('Ghost replay diverged')
    }
    record.push(input)
    if (before === 'racing' && live.phase() !== 'racing') {
      const s = live.state()
      if (s.phase !== 'lost' && (!replay || record.length < replay.tape.length)) {
        best.set(s.stage, { tape: record, hash: hash(s) })
      }
    }
  }
  return {
    ...live, step, ghost: () => ghost?.state(),
    bestTicks: (stage: number) => (best.get(stage)?.tape.length ?? 181) - 181,
    dispose() { live.dispose(); ghost?.dispose() },
  }
}
