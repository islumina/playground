import type { Frame } from '../../src/input'
import { brake, gas, left, right } from './sim'

export const bindings = {
  keys: { ArrowLeft:'left', ArrowRight:'right', ArrowDown:'brake', ArrowUp:'gas', Enter:'next', NumpadEnter:'next' },
  gestures:{ drag:{ left:'left', right:'right' } },
  pad: { left:'left', right:'right', up:'gas',
    down:'brake', rt:'gas', south:'main', lt:'brake', west:'brake', start:'start' },
} as const
export const controls = [
  {bit:left,label:'Left',action:'left',symbol:'◀'},
  {bit:right,label:'Right',action:'right',symbol:'▶'},
  {bit:brake,label:'Brake',action:'brake',symbol:'↓'},
  {bit:gas,label:'Gas',action:'gas',symbol:'↑'},
] as const
export function movement({ held }: Frame<string>) {
  return controls.reduce((mask, c) => held.includes(c.action) ? mask | c.bit : mask, held.includes('main') ? gas : 0)
}
