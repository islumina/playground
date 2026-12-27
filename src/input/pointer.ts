import type { Source } from './devices'
import { defaults } from './settings'

type Direction = 'left' | 'right' | 'up' | 'down'
type Directions<A> = Partial<Record<Direction,A>>
type Picker<A> = (x:number, y:number, current:A | undefined) => A | undefined
export type Gestures<A> = {
  swipe?: Directions<A>
  once?: boolean
  belowHeader?: boolean
  drag?: Directions<A>
  rightHalf?: A
  press?: Picker<A>
  tap?: A
  longPress?: A
  secondary?: A
}

export function stick(x:number,y:number,current?:string,radius = defaults.pointer.radius): Direction | undefined {
  if (Math.hypot(x,y) < radius) return
  const margin = radius * 2/3
  const west = current && Math.abs(x)<margin ? current==='left'||current==='down' : x<0
  const north = current && Math.abs(y)<margin ? current==='left'||current==='up' : y<0
  return north ? west ? 'left':'up' : west ? 'down':'right'
}

type Finger = {
  node:HTMLElement
  move:(e:PointerEvent) => void
  finish:(e?:PointerEvent) => void
}
export function pointer<A extends string>({ state, signal, dialog }:Source<A>, gestures:Gestures<A>, settings:typeof defaults.pointer) {
  const fingers = new Map<number,Finger>()
  const slides = new Map<HTMLElement,A>()
  const attachments = new Set<() => void>()
  function end(id:number, up?:PointerEvent, resetting = false) {
    const finger = fingers.get(id)
    if (!finger) return
    fingers.delete(id)
    finger.finish(up)
    if (!resetting) state.set('pointer/'+id)
    if (finger.node.hasPointerCapture?.(id)) finger.node.releasePointerCapture(id)
  }
  for (const name of ['pointerup','pointercancel','lostpointercapture'] as const)
    window.addEventListener(name, e => end(e.pointerId,name === 'pointerup' ? e : undefined), { signal, capture:true })

  function attach(node:HTMLElement, pick?:A | Picker<A>, follow = false) {
    if (signal.aborted) return
    const local = new AbortController(), options = { signal:local.signal }
    const { touchAction,userSelect,webkitUserSelect } = node.style
    Object.assign(node.style,{ touchAction:'none',userSelect:'none',webkitUserSelect:'none' })
    if (follow && typeof pick === 'string') slides.set(node,pick)
    function ignored(e:Event) {
      const target = e.target
      return target !== node && typeof Element !== 'undefined' && target instanceof Element && target.closest('button,a,input,textarea,select,dialog,header')
    }
    function down(e:PointerEvent) {
      const id = e.pointerId, source = 'pointer/'+id
      if (ignored(e) || fingers.has(id) || dialog()) return
      const g = pick === undefined ? gestures : {}
      if (g.belowHeader && e.clientY < (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0)) return
      const point = { x:e.clientX, y:e.clientY }
      function fire(action?:A) {
        if (!action || node.isConnected === false || dialog()) return
        state.set(source,action,undefined,point)
        state.set(source)
      }
      if (e.button === 2) return fire(g.secondary)
      if (e.button !== 0) return
      if ((g.swipe || g.tap) && [...fingers.values()].some(f => f.node === node)) return
      node.setPointerCapture(id)
      let x = point.x, y = point.y, last:Direction | undefined
      let tap = !!g.tap, timer:ReturnType<typeof setTimeout> | undefined
      let button = pick ?? g.press
      if (g.rightHalf) {
        const r = node.getBoundingClientRect()
        if (x >= r.left + r.width/2) button = g.rightHalf
      }
      function moved(e:PointerEvent) {
        return Math.hypot(e.clientX-x,e.clientY-y) >= settings.radius
      }
      function move(e:PointerEvent) {
        if (dialog()) return end(id)
        if (typeof button === 'function') {
          const r = node.getBoundingClientRect()
          const norm = (v:number) => Math.max(-1,Math.min(1,2*v-1))
          state.set(source,button(norm((e.clientX-r.left)/r.width),norm((e.clientY-r.top)/r.height),state.current(source)))
        } else if (button) {
          if (!follow) return
          for (const [target,action] of slides) {
            const { left,top,width,height } = target.getBoundingClientRect()
            if (e.clientX >= left && e.clientX < left+width && e.clientY >= top && e.clientY < top+height)
              return state.set(source,action)
          }
        } else if (g.swipe) {
          const dx = e.clientX-x, dy = e.clientY-y
          if (Math.max(Math.abs(dx),Math.abs(dy)) < settings.swipe || g.once && last) return
          x = e.clientX
          y = e.clientY
          const dir = Math.abs(dx)>Math.abs(dy) ? dx>0?'right':'left' : dy>0?'down':'up'
          if (dir !== last && g.swipe[dir]) {
            last = dir
            fire(g.swipe[dir])
          }
        } else if (g.drag) {
          const dx = e.clientX-x
          last = g.drag.up ? stick(dx,e.clientY-y,last,settings.radius)
            : Math.abs(dx)<settings.radius ? undefined : dx<0?'left':'right'
          state.set(source,last && g.drag[last])
        } else if (moved(e)) {
          tap = false
          clearTimeout(timer)
        }
      }
      fingers.set(id,{ node, move, finish(up) {
        clearTimeout(timer)
        if (tap && up && !moved(up)) fire(g.tap)
      } })
      if (typeof button === 'string') state.set(source,button)
      else if (button) move(e)
      else if (g.longPress) timer = setTimeout(() => {
        tap = false
        fire(g.longPress)
      },settings.longPress)
    }
    node.addEventListener('pointerdown',down,options)
    if (follow || !pick && !gestures.press) node.addEventListener('pointermove',e => {
      const f = fingers.get(e.pointerId)
      if (f?.node === node) f.move(e)
    },options)
    node.addEventListener('contextmenu',e => { if (!ignored(e)) e.preventDefault() },options)
    function cleanup() {
      if (!attachments.delete(cleanup)) return
      local.abort()
      slides.delete(node)
      for (const [id,f] of fingers) if (f.node === node) end(id)
      Object.assign(node.style,{ touchAction,userSelect,webkitUserSelect })
    }
    attachments.add(cleanup)
    return cleanup
  }
  signal.addEventListener('abort',() => { for (const remove of attachments) remove() })
  return {
    reset() { for (const id of fingers.keys()) end(id,undefined,true) },
    touch:(pick:A | Picker<A>, { follow = false } = {}) => (node:HTMLElement) => attach(node,pick,follow),
    area:(node:HTMLElement) => attach(gestures.belowHeader ? document.documentElement : node),
  }
}
