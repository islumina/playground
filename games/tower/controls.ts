export const bindings = {
  keys:{ Enter:'wave', NumpadEnter:'wave', KeyW:'wave', Space:'pause', KeyX:'speed', KeyU:'upgrade',
    KeyS:'sell', KeyA:'arrow', KeyC:'cannon', KeyF:'frost', Digit1:'1', Digit2:'2', Digit3:'3', Digit4:'4', Digit5:'5', Digit6:'6' },
  pad:{ left:'left', right:'right', up:'up', down:'down', south:'main', west:'heavy', north:'ice',
    east:'remove', start:'start', rb:'speed', select:'mute' },
} as const

type Point = { x:number, y:number }
export function nearest(sites:Point[], site:number, direction:'left'|'right'|'up'|'down') {
  const origin = sites[site]!
  let best = site, distance = Infinity
  sites.forEach(({x,y},i) => {
    const dx = x-origin.x, dy = y-origin.y
    const along = {left:-dx,right:dx,up:-dy,down:dy}[direction]
    const length = Math.hypot(dx,dy)
    if (along >= Math.abs(direction==='left' || direction==='right' ? dy : dx) && along>0 && length<distance) {
      best = i
      distance = length
    }
  })
  return best
}
