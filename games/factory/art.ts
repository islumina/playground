import { Texture } from 'pixi.js'
import { height, width, rx, ry, rise } from './geometry'
import type { Good, Kind } from './levels'

type Pen = CanvasRenderingContext2D
const ink = '#13354a', cream = '#fff1c4', gold = '#ffbf42', red = '#ef6241'
export function paint(w: number, h: number, draw: (p: Pen) => void) {
  const c = document.createElement('canvas')
  c.width = w*2
  c.height = h*2
  const p = c.getContext('2d')!
  p.scale(2,2)
  p.lineCap = p.lineJoin = 'round'
  draw(p)
  return Texture.from(c)
}

function path(p: Pen, colour: string, points: number[], stroke = 0) {
  p.beginPath()
  for (let j=0;j<points.length;j+=2) p.lineTo(points[j]!,points[j+1]!)
  if (stroke) { p.lineWidth = stroke; p.strokeStyle = colour; p.stroke() }
  else { p.fillStyle = colour; p.fill() }
}
function oval(p: Pen, colour: string, x: number,y: number,r: number,h = r) {
  p.fillStyle = colour
  p.beginPath()
  p.ellipse(x,y,r,h,0,0,Math.PI*2)
  p.fill()
}
function block(p: Pen, x: number,y: number,r: number,h: number, top: string,left: string,right: string) {
  const d = r*ry/rx
  path(p,left,[x-r,y-h,x,y+d-h,x,y+d,x-r,y])
  path(p,right,[x+r,y-h,x,y+d-h,x,y+d,x+r,y])
  path(p,top,[x-r,y-h,x,y-d-h,x+r,y-h,x,y+d-h])
}

export function sea(p: Pen) {
  const gradient = p.createLinearGradient(0,0,width,height)
  gradient.addColorStop(0,'#238aa2')
  gradient.addColorStop(.48,'#27b6ba')
  gradient.addColorStop(1,'#116284')
  p.fillStyle = gradient
  p.fillRect(0,0,width,height)
  for (let i=0;i<230;i++) {
    const x = (i*313)%width, y = i*i*71%599
    oval(p,'#a8ffef22',x,y,7+i%31,2+i%4)
  }
  for (const [x,y,size] of [[103,139,1],[714,476,.89],[637,506,.43],[174,154,.36]] as const) {
    p.save()
    p.translate(x,y)
    p.scale(size,size)
    oval(p,'#88ece0',0,0,69,27)
    oval(p,'#1c6578',6,1,56,23)
    oval(p,'#ffcf84',0,-4,55,22)
    oval(p,'#94ca6d',-6,-9,43,16)
    for (const a of [-25,19,-3]) {
      const b = a===-3 ? -24 : 0
      path(p,'#764031',[a,b,a,b-29],7)
      for (let j=0;j<3;j++) {
        const k = b-11-j*14, r = 23-j*4
        path(p,'#17605b',[a-r,k,a,k-35,a+r,k,a,k+7])
        path(p,j===2?'#aff186':'#46b978',[a-r,k,a,k-35,a,k+7])
      }
    }
    p.restore()
  }
  p.translate(701,122)
  oval(p,'#d2fff6',0,2,58,14)
  oval(p,'#124969',4,0,48,12)
  path(p,'#8e402d',[-49,-12,44,-12,29,5,-31,5])
  path(p,gold,[-49,-12,44,-12],5)
  path(p,ink,[0,-13,0,-97],4)
  path(p,cream,[-4,-87,-42,-23,-4,-19])
  path(p,'#ffc664',[5,-70,37,-20,5,-19])
  path(p,red,[0,-98,-26,-93,0,-86])
}

export function tile(p: Pen,h: number) {
  p.translate(100,60)
  const base = 29+rise*h
  for (const [i,c] of ['#8af4df','#f2ffdc','#217383'].entries())
    block(p,0,base+5-i*2,rx+8-i*4,1,c,c,c)
  block(p,0,base,rx,base,'#b47b55','#c48959','#88543d')
  block(p,0,base-7,rx,base-7,'#df995c','#e6ab67','#af6b45')
  for (const x of [-65,-35,18,54,77]) {
    const y = ry-Math.abs(x)*ry/rx
    path(p,'#71383159',[x,y+12,x,y+base-7],3)
    path(p,'#ffdd9e66',[x+4,y+12,x+4,y+base-9],2)
  }
  block(p,0,10,rx,10,'#fff2bc','#73955b','#426e57')
  block(p,0,2,rx-2,2,h?'#f2d797':'#aed87c','#d6ef90','#699967')
  block(p,0,0,rx-6,0,h?'#ffe8ac':'#c9e691','','')
  for (const x of [-57,57]) oval(p,'#627c4744',x,0,4,2)
  path(p,'#68783966',[-8,0,8,0],3)
  path(p,'#68783966',[0,-5,0,5],3)
  if (h) path(p,cream,[0,21,10,27,0,33,-10,27])
}

export function good(p: Pen, kind: Good) {
  p.translate(40,42)
  oval(p,'#17293866',5,6,26,8)
  if (kind === 'Wood') {
    path(p,'#6f3526',[-16,-17,14,-1],21)
    path(p,'#ca7542',[-16,-21,14,-5],11)
    oval(p,'#ffcf85',14,-1,9,10)
    oval(p,'#b75d32',14,-1,5,6)
    oval(p,cream,14,-1,2,3)
  } else if (kind === 'Clay') {
    for (const x of [-10,9,1]) {
      const y = x===1?-15:-5
      oval(p,'#8d382c',x,y,13,10)
      oval(p,'#f28c60',x-2,y-4,10,6)
    }
  } else {
    for (const y of [4,-4]) block(p,0,y,23,7,kind==='Brick'?'#ff7952':'#ffcf6b',kind==='Brick'?'#da4535':'#dc8132','#84392b')
    path(p,cream,[-10,-17,10,-5],4)
  }
}

export function building(p: Pen, kind: Kind, f: number, dir: number) {
  p.translate(90,121)
  p.shadowBlur=16
  p.shadowColor='#13354a88'
  oval(p,'#13354a48',15,9,53,22)
  p.shadowBlur=0
  block(p,0,4,54,12,'#517989','#29495c',ink)
  block(p,0,-8,48,4,'#254154','#92bbba','#436277')
  if (kind==='Belt') {
    if (dir%2) p.scale(-1,1)
    if (dir>=2) f=3-f
    for (let i=-2;i<=2;i++) {
      const x = i*12+f*3-5
      path(p,'#80acb0',[x-14,x*.55-4,x+14,x*.55-20],6)
    }
  } else if (kind==='Wood'||kind==='Clay') {
    block(p,0,-10,44,12,'#ffcf74','#b75e39','#843d32')
    for (const x of [-14,15,0]) {
      p.save()
      p.translate(x-40,(x?-65:-84))
      good(p,kind)
      p.restore()
    }
  } else if (kind==='Port') {
    block(p,0,-10,42,15,cream,'#ed9651','#aa5141')
    path(p,ink,[-10,-20,-10,-98],6)
    path(p,cream,[-11,-22,-11,-98],3)
    path(p,red,[-8,-96,39+f*2,-88,25,-76,39,-62,-8,-69])
    path(p,cream,[0,-82,7,-76,20,-87],5)
    oval(p,gold,-10,-100,5)
  } else if (kind==='Saw') {
    block(p,0,-10,43,17,gold,'#e27929','#a63c29')
    p.translate(0,-46)
    p.rotate(f*Math.PI/24)
    for (let j=0;j<12;j++) {
      p.rotate(Math.PI/6)
      path(p,ink,[-9,-22,5,-33,9,-21])
      path(p,cream,[-6,-22,3,-29,6,-20])
    }
    for (const [j,c] of ['#effff9','#81acbe',ink,gold].entries()) oval(p,c,0,0,24-j*6)
  } else if (kind==='Kiln') {
    block(p,0,-12,39,36,'#ffac50','#e96640','#a4372d')
    block(p,0,-48,19,24,'#ffca7a','#bd5033','#772b32')
    block(p,0,-69,24,7,ink,'#eb7655','#893330')
    oval(p,ink,-17,-22,15,18)
    oval(p,red,-17,-20,11,11+f*2)
    oval(p,gold,-19,-17,7,8+f)
    oval(p,'#fff7cfbb',f*4,-84-f*5,8-f)
  } else {
    for (const x of [-23,23]) block(p,x,-13,9,60,gold,'#f7ae27','#a15024')
    if (kind==='Lift') {
      block(p,0,-71,39,7,cream,'#f59e19','#cc5122')
      block(p,0,-14-f*10,38,8,'#ffda66','#ed7b24',ink)
    } else {
      path(p,ink,[-28,-73,46,-88],16)
      path(p,gold,[-28,-77,46,-92],11)
      path(p,ink,[42,-92,42,-50+f*5],4)
      oval(p,gold,42,-50+f*5,8)
    }
  }
}
