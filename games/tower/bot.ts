import type { createSim, Input } from './sim'

export function play(plan: 'campaign' | 'empty' | 'single', sim: ReturnType<typeof createSim>) {
  const inputs: Input[] = []
  function send(input: Input) {
    const reason = sim.step(input)
    if (reason) throw Error(reason)
    inputs.push(input)
  }
  for (let map = 0; map < 3; map++) {
    send('next')
    if (plan === 'single') send({ type: 'build', gun: 'arrow', pad: 1 })
    if (plan === 'campaign') {
      send({ type: 'build', gun: 'cannon', pad: 0 })
      send({ type: 'build', gun: 'arrow', pad: 1 })
    }
    for (let wave = 1; wave <= 5; wave++) {
      if (plan === 'campaign') {
        if (wave === 2) send({ type: 'upgrade', pad: 0 })
        if (wave === 3) {
          send({ type: 'upgrade', pad: 1 })
          send({ type: 'build', gun: 'frost', pad: 2 })
        }
        if (wave === 4) {
          send({ type: 'upgrade', pad: 1 })
          send({ type: 'build', gun: 'arrow', pad: 3 })
        }
        if (wave === 5) {
          send({ type: 'upgrade', pad: 0 })
          send({ type: 'upgrade', pad: 3 })
        }
      }
      send('start')
      for (let t = 0; t < 1200 && sim.phase() === 'wave'; t++) send('tick')
      if (sim.phase() === 'defeat') return inputs
    }
  }
  return inputs
}
