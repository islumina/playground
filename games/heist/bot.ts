import { createRng } from '../../src/core/rng'
import { levels, route } from './levels'
import { stride, type Input } from './sim'

export function plan(seed:number) {
  const rng=createRng(seed)
  return levels.map((map,i)=>{
    let p=map.spawn
    const moves=[...map.letters,map.exit].flatMap(end=>{
      const path=route(map,p,end)
      p=end
      return path.map(dir=>({dir,delay:Math.floor(rng.next()*7)}))
    })
    return {wait:[150,45,30][i]!,moves}
  })
}

export function play(seed=1):Input[] {
  const tape:Input[]=[]
  const wait=(ticks:number)=>Array<Input>(ticks).fill('wait')
  for(const district of plan(seed)) {
    tape.push('next',...wait(district.wait))
    for(const {dir,delay} of district.moves) tape.push(...wait(delay),dir,...wait(stride-1))
  }
  return tape
}

export function lose():Input[] {
  const first=plan(1)[0]!
  return ['next',...first.moves.flatMap(({dir})=>Array<Input>(stride).fill(dir))]
}
