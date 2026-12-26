import { Texture } from 'pixi.js'
import { createRng } from '../../src/core/rng'

type Brush = CanvasRenderingContext2D
function paint(w: number, h: number, draw: (c: Brush) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  return Texture.from(canvas, true)
}
function shape(c: Brush, colour: string, ...p: number[]) {
  c.fillStyle = colour
  c.beginPath()
  for (let i=0;i<p.length;i+=2) c.lineTo(p[i]!,p[i+1]!)
  c.closePath()
  c.fill()
}
function disc(c: Brush, colour: string, x: number, y: number, r: number) {
  c.fillStyle = colour
  c.beginPath()
  c.arc(x,y,r,0,Math.PI*2)
  c.fill()
}
const ink = '#161431', cream = '#fff5bc'

export function sky(stage: number) {
  return paint(960,800,c => {
    const rand = createRng(188+stage).next
    const gradient = c.createLinearGradient(0,0,0,235)
    gradient.addColorStop(0,['#6934a2','#154374','#100d36'][stage]!)
    gradient.addColorStop(.65,['#ff7489','#6ddcc6','#93215f'][stage]!)
    gradient.addColorStop(1,['#ffda86','#fff0ac','#ff7944'][stage]!)
    c.fillStyle = gradient
    c.fillRect(0,0,960,600)
    for (let i=0;i<95;i++) disc(c,'#ffffff9a',rand()*960,rand()*133,rand()*1.4)
    for (const r of [104,84,68]) disc(c,r===68 ? cream : '#ffdf8224',251,136,r)
    for (let j=0;j<8;j++) {
      c.fillStyle = '#ff8468'
      c.fillRect(181,137+j*9,140,j*.8+1)
    }
    for (let i=0;i<20;i++) {
      const x=rand()*960,y=65+rand()*100
      shape(c,'#ffded755',x,y,x+90,y-6,x+52,y,x+150,y+2,x+34,y+4)
    }
    for (let layer=0;layer<2;layer++) {
      for (let x=-50;x<1100;x+=82+rand()*75) {
        const y=125+rand()*81+layer*53
        shape(c,layer ? '#382657' : '#75407e',x-152,320,x,y,x+42,y+28,x+61,y+26,x+178,320)
        shape(c,layer ? '#574078' : '#ad5587',x-152,320,x,y,x-9,y+36,x-39,y+54,x-45,y+80)
      }
    }
    if (stage===2) {
      shape(c,ink,390,270,605,112,678,112,900,270)
      for (let i=0;i<6;i++) {
        const x=610+i*12
        shape(c,'#ff562b',x,112,x+8,112,x+15*i,163,x+8*i,160,x+i*19,212,x+3*i,151,x+10*i,154)
      }
      for (let i=0;i<100;i++) disc(c,'#ffae58',636+rand()*134-67,rand()*110,rand()*2)
    }
    c.fillStyle=['#268da8','#255259','#4a2047'][stage]!
    c.fillRect(0,248,960,552)
    for (let i=0;i<230;i++) {
      c.fillStyle=rand()<.3 ? '#ffe5ad66' : '#ffffff20'
      c.fillRect(rand()*960,248+rand()*535,rand()*86,rand()*4)
    }
  })
}

function car(colour: string, braking = false) {
  return paint(200,128,c => {
    for (const x of [10,152]) {
      c.fillStyle=ink
      c.fillRect(x,82,38,45)
    }
    shape(c,ink,0,68,26,53,49,10,69,4,138,4,155,11,176,53,200,68,192,111,8,111)
    shape(c,colour,2,67,29,52,51,12,72,7,137,7,151,13,173,52,198,67,193,99,7,99)
    shape(c,'#fff9dd',32,49,51,12,72,7,137,7,146,12,57,16)
    shape(c,ink,37,53,58,16,144,16,165,53)
    shape(c,'#545988',43,49,61,19,140,19,154,41)
    shape(c,'#ffac98',45,46,61,19,103,19)
    shape(c,'#ffffff75',6,67,34,53,166,53,196,67)
    shape(c,'#210d4080',3,69,197,69,192,99,8,99)
    c.fillStyle=ink
    c.fillRect(12,74,176,20)
    c.fillRect(41,58,118,6)
    for (const x of [25,48,152,175]) {
      disc(c,braking?'#ff1d37':'#e72846',x,84,10)
      disc(c,braking?cream:'#ff946a',x,84,6)
      if (braking) disc(c,'#ff184f88',x,84,21)
    }
    c.fillStyle=cream
    c.fillRect(77,88,46,16)
    c.fillStyle=ink
    c.font='bold 14px monospace'
    c.fillText('CC 01',79,101)
    for (const x of [31,169]) {
      disc(c,'#c4ced8',x,109,8)
      disc(c,ink,x,109,5)
    }
  })
}

function tree(stage: number) {
  return paint(240,350,c => {
    shape(c,'#38203e',106,350,118,193,94,59,130,59,144,198,138,350)
    shape(c,'#b76250',106,350,118,193,94,59,104,59,128,198,115,350)
    if (!stage) {
      for (let i=0;i<9;i++) {
        c.save()
        c.translate(110,76)
        c.rotate(i*.57-2.3)
        shape(c,'#173852',0,0,34,-26,73,-25,126,18,74,-2,68,-13,65,-3,42,-10,31,-5)
        shape(c,i<5?'#46c5a3':'#208287',0,0,34,-26,73,-25,126,18,70,-17,35,-17)
        c.restore()
      }
    } else {
      for (let i=0;i<3;i++) {
        const y=290-i*81,w=105-i*20
        shape(c,stage===1?'#103744':ink,120-w,y,120,y-151,120+w,y,136,y-18,98,y)
        shape(c,stage===1?'#38927a':'#622449',120-w,y,120,y-151,96,y-46,65,y-35)
      }
    }
  })
}

function sign(direction: number) {
  return paint(120,180,c => {
    c.fillStyle=ink
    c.fillRect(54,46,12,134)
    c.fillRect(0,8,120,92)
    c.fillStyle='#ffcc36'
    c.fillRect(5,13,110,82)
    if (direction<0) { c.translate(120,0); c.scale(-1,1) }
    shape(c,ink,23,21,58,21,97,54,58,87,23,87,59,54)
  })
}

export function atlas() {
  return {
    player:car('#ff4427'), braking:car('#ff4427',true), blue:car('#34c7ff'),
    lime:car('#b7ed43'), gold:car('#ffbd1a'), traffic:car('#c9bedc'),
    palm:tree(0), pine:tree(1), ash:tree(2), left:sign(-1), right:sign(1),
    dust:paint(64,64,c => disc(c,'#ffd191',32,32,31)),
    shade:paint(200,48,c => {
      c.scale(1,.24)
      const g=c.createRadialGradient(100,100,0,100,100,100)
      g.addColorStop(0,'#100c25ef')
      g.addColorStop(.72,'#100c2599')
      g.addColorStop(1,'#100c2500')
      c.fillStyle=g
      c.fillRect(0,0,200,200)
    }),
  }
}
