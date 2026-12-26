import { createRuntime, defineMachine } from 'aifsmjs'
import { not } from 'aifsmjs/guards'
import { createScheduler } from 'aifsmjs/timer'

const search = defineMachine({
  id:'search', initial:'suspicious', context:{},
  states:{
    suspicious:{ on:{ spot:'chase', timeout:'return' } },
    chase:{ on:{ timeout:'return' } },
    return:{ on:{ spot:'chase' } },
  },
})
const watch = defineMachine({
  id:'watch', initial:'patrol', context:{},
  states:{
    patrol:{ on:{ alert:'alert' } },
    alert:{ sub:search, on:{ home:'patrol', noise:{target:'alert',guard:not<{}, {type:string}>('chasing')} } },
  },
})

export function mind() {
  let now=0, due=0, fire:(()=>void)|undefined
  const timer=createScheduler({
    setTimeout(fn,ms) { fire=fn; due=now+ms*60/1000; return fn },
    clearTimeout() { fire=undefined; due=0 },
  })
  const brain=createRuntime(watch,{guards:{ chasing:()=>mode()==='chase' }})
  function mode():string { return brain.subRuntime()?.getSnapshot().value ?? 'patrol' }
  function arm(ms:number) {
    timer.cancelAll()
    timer.after(ms,()=>brain.subRuntime()?.send({type:'timeout'}))
  }
  return {
    mode, deadline:()=>due,
    update(tick:number, visible:boolean, noise:boolean, home:boolean) {
      now=tick
      if (fire && now>=due) {
        const fn=fire
        fire=undefined
        due=0
        fn()
      }
      if (visible || noise) {
        if (mode()==='patrol') brain.send({type:'alert'})
        else if (!visible) brain.send({type:'noise'})
        if (visible) {
          brain.subRuntime()?.send({type:'spot'})
          arm(1500)
        } else if (mode()==='suspicious') arm(3500)
      } else if (home && mode()==='return') brain.send({type:'home'})
      return mode()
    },
    dispose() { timer.cancelAll(); brain.dispose() },
  }
}
