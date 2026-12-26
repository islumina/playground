import { movement } from '../controls'
import { expect,it } from 'vitest'
import { onAdd,onRemove } from 'aiecsjs/observers'
import { record,replay } from '../../../src/core/replay'
import { createSim,loose,stride,type Input } from '../sim'
import { play,lose } from '../bot'
import { mind } from '../watch'
import { animator } from '../animation'
import { dirs,levels,route } from '../levels'

it('delivers all nine by ordinary inputs and replays, with a one-input control',()=>{
  const sim=createSim()
  expect(sim.state().phase).toBe('title')
  const changes:string[]=[]
  const add=onAdd(sim.world,loose,()=>changes.push('+'))
  const remove=onRemove(sim.world,loose,()=>changes.push('-'))
  const log=record(sim,play())
  expect(changes.join('')).toBe('---+++---+++---')
  expect(log.events.filter(e=>e==='letter')).toHaveLength(9)
  expect(sim.state().phase).toBe('won')
  expect(replay(createSim(),log)).toEqual(log)
  const inputs=log.inputs.slice()
  inputs[inputs.length-stride]='wait'
  expect(replay(createSim(),{inputs}).hash).not.toBe(log.hash)
  add();remove();sim.dispose()
})

it('loses in the open, retries and can wait behind cover',()=>{
  const sim=createSim()
  record(sim,lose())
  expect(sim.state().phase).toBe('lost')
  sim.step('retry')
  record(sim,Array<Input>(stride*2).fill('left'))
  record(sim,Array<Input>(300).fill('wait'))
  expect(sim.state()).toMatchObject({phase:'playing',exposure:0})
})

it('a pebble attracts a warden, expires and cannot interrupt a chase',()=>{
  const sim=createSim()
  sim.step('next')
  sim.step('throw')
  expect(sim.state().stone).toEqual({x:4,y:8})
  expect(sim.state().guards[0]).toMatchObject({mode:'suspicious',target:{x:4,y:8}})
  sim.step('throw')
  expect(sim.events()).toEqual([])
  const brain=mind()
  expect(brain.update(1,false,true,false)).toBe('suspicious')
  expect(brain.update(210,false,false,false)).toBe('suspicious')
  expect(brain.update(211,false,false,false)).toBe('return')
  expect(brain.update(212,false,false,true)).toBe('patrol')
  expect(brain.update(213,true,false,false)).toBe('chase')
  expect(brain.update(214,false,true,false)).toBe('chase')
  expect(brain.update(303,false,false,false)).toBe('return')
  brain.dispose()
})

it('uses all directional frames for both kinds, including sneak and the second foot',()=>{
  for(const kind of ['courier','warden'] as const) {
    const anim=animator(kind)
    const a=createSim().state().player
    for(const dir of dirs) for(const [pose,label] of ['idle','walk','sneak'].entries()) {
      for(const [index,tick] of [0,10].entries())
        expect(anim.frame({...a,dir,pose},tick)).toBe([kind,dir,label+index].join('-'))
    }
    anim.dispose()
  }
})

it('blocks the wall to the left and takes longer to sneak',()=>{
  const sim=createSim()
  sim.step('next')
  sim.step('up')
  record(sim,Array<Input>(stride-1).fill('wait'))
  sim.step('left')
  expect(sim.state().player).toMatchObject({x:4,y:11,left:0})
  sim.step('slow-up')
  expect(sim.state().player).toMatchObject({duration:24,pose:2})
})

it('clears each district with 0 to 6 ticks of delay per tap for 100 seeds',()=>{
  for(let seed=1;seed<=100;seed++) {
    const sim=createSim()
    for(const input of play(seed)) sim.step(input)
    const {phase,level}=sim.state()
    expect(phase,`seed ${seed}, district ${level+1}`).toBe('won')
    sim.dispose()
  }
},60000)

it('catches an immediate shortest walk in every district',()=>{
  for(const [index,map] of levels.entries()) {
    const routes=['012','021','102','120','201','210'].map(order=>{
      let p=map.spawn
      return [...Array.from(order,n=>map.letters[Number(n)]!),map.exit].flatMap(end=>{
        const path=route(map,p,end)
        p=end
        return path
      })
    })
    const shortest=Math.min(...routes.map(path=>path.length))
    for(const path of routes.filter(path=>path.length===shortest)) {
      const sim=createSim(index)
      sim.step('next')
      for(const d of path) for(let i=0;i<stride;i++) sim.step(d)
      expect(sim.state().phase,map.name).toBe('lost')
      sim.dispose()
    }
  }
})

it('turn taps and fallback direction', () => {
  expect(movement({held:['up','slow'],pressed:['left']},false)).toBe('slow-left')
  expect(movement({held:['up'],pressed:[]},false)).toBe('up')
})
