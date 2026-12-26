import { createRng } from '../../src/core/rng'
import { createSim, gas, left, right, type Input, type State } from './sim'

export function pilot(seed: number) {
  const rng = createRng(seed)
  let due = -1, pending = gas, held = gas
  return (s: State) => {
    if (s.phase !== 'racing') {
      due = -1
      held = gas
      return held
    }
    if (due < 0) {
      pending = steerTowardsGap(s)
      due = s.tick + Math.floor(rng.next()*7)
    }
    if (s.tick >= due) {
      held = pending
      due = -1
    }
    return held
  }
}

function steerTowardsGap(s: State) {
  const p = s.cars[0]!
  const threats = s.cars.slice(1).filter(c => c.z > p.z - 300 && c.z < p.z + 2600)
  const target = [-335,335,-710,710,0].filter(x => threats.every(c => Math.abs(c.x-x) >= 315))
    .sort((a,b) => Math.abs(a-p.x) - Math.abs(b-p.x))[0] ?? -335
  return gas | (p.x < target - 12 ? right : p.x > target + 12 ? left : 0)
}

export function drive(steer = true, seed = 1) {
  const decide = pilot(seed)
  const sim = createSim()
  const tape: Input[] = []
  for (let i = 0; i < 8000 && sim.phase() !== 'lost' && sim.phase() !== 'won'; i++) {
    const s = sim.state()
    let input: Input = gas
    if (s.phase === 'title' || s.phase === 'cleared') input = 'start'
    else if (steer) {
      input = decide(s)
    }
    tape.push(input)
    sim.step(input)
  }
  sim.dispose()
  return tape
}
