import { createSpriteAnimator, type SpriteGraph } from 'aispritejs'
import { dirs } from './levels'
import type { Actor } from './sim'

function graph(kind:string):SpriteGraph {
  const states:Record<string,{animation:string,loop:boolean}>={}
  const animations:Record<string,string[]>={}
  const transitions:SpriteGraph['transitions'][number][]=[]
  for (const [face,d] of dirs.entries()) for (const [pose,name] of ['idle','walk','sneak'].entries()) {
    const to=kind+'-'+d+'-'+name
    states[to]={animation:to,loop:true}
    animations[to]=[to+'0',to+'1']
    transitions.push({from:'*',to,when:[
      {input:'face',op:'Equals',value:face},{input:'pose',op:'Equals',value:pose},
    ]})
  }
  return {inputs:{face:{type:'number'},pose:{type:'number'}},initial:kind+'-up-idle',
    defaultFrameDuration:145,states,animations,transitions}
}
const graphs={courier:graph('courier'),warden:graph('warden')}
export function animator(kind:keyof typeof graphs) {
  const anim=createSpriteAnimator(graphs[kind])
  return {
    frame(a:Actor,tick:number) {
      // Absolute phase also renders a replay batch that skipped intermediate frames.
      anim.reset()
      anim.setInput('face',dirs.indexOf(a.dir))
      anim.setInput('pose',a.pose)
      anim.update(0)
      anim.update(tick*1000/60)
      return anim.activeFrameKey
    },
    dispose:()=>anim.dispose(),
  }
}
