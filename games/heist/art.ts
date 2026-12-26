import { Sprite, Texture } from 'pixi.js'

const ink='#0c1426', gold='#fdc269', mint='#64ffdb', paper='#fff6d5'
function draw(key:string) {
  const canvas=document.createElement('canvas')
  canvas.width=320
  canvas.height=400
  const c=canvas.getContext('2d')!
  c.scale(2,2)
  c.translate(80,130)
  function poly(fill:string,...pts:number[]) {
    c.fillStyle=fill
    c.beginPath()
    for(let i=0;i<pts.length;i+=2) c.lineTo(pts[i]!,pts[i+1]!)
    c.closePath()
    c.fill()
  }
  function oval(fill:string,x:number,y:number,w:number,h=w) {
    c.fillStyle=fill
    c.beginPath()
    c.ellipse(x,y,w,h,0,0,7)
    c.fill()
  }
  function rect(fill:string,x:number,y:number,w:number,h:number) {
    c.fillStyle=fill
    c.fillRect(x,y,w,h)
  }
  function glow(col:string,x:number,y:number,r:number) {
    const grad=c.createRadialGradient(x,y,0,x,y,r)
    grad.addColorStop(0,col+'bb')
    grad.addColorStop(1,col+'00')
    c.fillStyle=grad
    c.fillRect(x-r,y-r,2*r,2*r)
  }
  function block(w:number,y:number,h:number,top:string,left:string,right:string) {
    poly(left,-w,y,-w,y-h,0,y-h+w/2,0,y+w/2)
    poly(right,w,y,w,y-h,0,y-h+w/2,0,y+w/2)
    poly(top,-w,y-h,0,y-h-w/2,w,y-h,0,y-h+w/2)
  }
  if(key.startsWith('tile')) {
    const i=Number(key.slice(4))
    block(48.5,7,7,'#152039','#152039','#101728')
    block(47,3,3,['#364669','#3b4d70','#404d70','#344563','#446174','#415c70'][i]!,'#293655','#23314c')
    poly('#ffffff20',-47,0,0,-23,44,-1,0,-21)
    poly('#15203955',-32,-6,10,15,11,14,-31,-7)
    if(i===1 || i===5) {
      for(let j=0;j<6;j++) oval('#90a6b83d',j*4-19,-5+(j*j%7),j%3+1,1)
    }
  } else if(key==='stairs') {
    for(let i=0;i<6;i++){
      const x=20-i*8,y=-30+i*12
      poly('#162942',x-28,y-10,x+20,y+14,x+20,y+22,x-28,y-2)
      poly('#8bb4bc',x-28,y-10,x-20,y-14,x+28,y+10,x+20,y+14)
      poly(gold,x-28,y-10,x-26,y-11,x+22,y+13,x+20,y+14)
    }
  } else if(key.startsWith('wall')) {
    block(47,18,83,'#455978','#27324f','#151e36')
    for(let i=0;i<4;i++) {
      const y=14-i*20
      poly('#10182c',-47,y,0,y+23,47,y,47,y+2,0,y+25,-47,y+2)
      const x=i%2?14:32
      rect('#17233b',-x,y+5-x/2,2,19)
      rect('#10182d',x,y+5-x/2,2,19)
    }
    block(48,-57,7,'#344b6e','#536788','#273558')
    block(48,-66,6,'#7085a0','#a3b8bd','#405476')
    block(41,-72,1,'#536789','#243456','#334563')
    if(key==='wall-lit') {
      poly('#962e45',-38,-54,-9,-40,-9,2,-24,-14,-38,-12)
      poly(gold,-31,-32,-24,-40,-17,-25,-24,-18)
      rect(ink,14,-48,15,27)
      rect(gold,17,-44,9,18)
      glow('#ffa238',22,-36,37)
      rect(paper,19,-43,4,14)
    }
  } else if(key==='crate') {
    block(37,0,43,'#cd8856','#975535','#62334a')
    for(const f of [1,-1]){
      c.save()
      c.transform(f,-.5,0,1,0,17)
      rect('#452a38',3,-40,31,38)
      for(let i=0;i<4;i++) rect(f===1?'#874437':'#b06740',5+i*7,-38,6,33)
      poly(f===1?'#b86d43':'#e49a58',4,-37,10,-37,33,-10,33,-4,27,-4,4,-31)
      for(const x of [4,30]) for(const y of [-37,-5]) oval(ink,x,y,1.7)
      c.restore()
    }
    for(let i=-12;i<=12;i+=12) poly('#814435',i-18,-34-i/2,i+18,-52-i/2,i+20,-51-i/2,i-16,-33-i/2)
  } else if(key==='letter') {
    glow('#ffb53e',0,-24,42)
    c.rotate(-.13)
    rect(ink,-18,-37,36,26)
    rect(paper,-16,-35,32,22)
    poly('#df9552',-16,-35,0,-18,16,-35)
    poly('#fffce4',-16,-35,0,-23,16,-35)
    oval('#c33439',0,-23,4)
    poly(gold,-6,-5,6,-5,0,1)
  } else if(key==='exit') {
    block(35,0,7,'#326d77','#23324b',ink)
    for(const x of [-22,22]) {
      rect(ink,x-6,-66,12,66)
      rect(mint,x-3,-62,4,60)
    }
    rect(ink,-32,-74,64,14)
    rect(mint,-32,-74,64,4)
    glow('#43ffb8',0,-34,40)
    poly(paper,-13,-35,0,-49,13,-35,5,-35,5,-21,-5,-21,-5,-35)
  } else if(key==='shadow') {
    for(let i=0;i<7;i++) oval('#04081921',10+i,6+i,33+i,15+i)
  } else if(key==='outline') {
    c.strokeStyle=paper
    c.lineWidth=3
    c.beginPath()
    c.moveTo(-15,-4)
    c.lineTo(-10,-24)
    c.arc(0,-36,15,2.4,7.05)
    c.lineTo(15,-4)
    c.closePath()
    c.stroke()
  } else {
    const hero=key.startsWith('courier'), back=key.includes('-up-')||key.includes('-left-')
    const slow=key.includes('sneak'), step=key.endsWith('1')?1:-1
    const foot=key.includes('idle')?0:step*4
    if(key.includes('-left-')||key.includes('-down-')) c.scale(-1,1)
    oval(ink,-7+foot,-4,6,5)
    oval(ink,7-foot,-5,6,5)
    c.translate(0,slow?8:step)
    if(hero) poly('#ea4852',-6,-29,-31,-24+step*3,-23,-19,-32,-15,-9,-19)
    poly(ink,-16,-7,-9,-32,10,-32,16,-7,0,-3)
    poly(hero?'#10bcae':'#ac3544',-14,-9,-9,-31,7,-31,12,-9,-3,-6)
    poly(hero?'#08777f':'#65283e',-2,-7,4,-30,10,-28,15,-9)
    poly(gold,-11,-25,8,-13,8,-16,-9,-28)
    oval(ink,0,-39,18,17)
    oval(hero?'#17989c':'#3d3658',0,-40,16,15)
    if(hero) {
      poly(mint,-16,-39,-13,-53,-3,-59,11,-53,0,-53,-9,-49)
      oval('#f35249',-1,-26,14,4)
    } else {
      rect(ink,-18,-53,35,12)
      rect(gold,-18,-46,35,3)
      oval('#705372',-1,-53,18,5)
      oval('#ff6251',-6,-61,5,7)
      rect(ink,14,-24,14,18)
      rect(gold,16,-22,10,13)
      glow('#ffb32e',21,-15,26)
      rect(paper,18,-22,6,12)
    }
    if(!back) {
      oval(ink,5,-37,13,8)
      for(const x of [2,12]) oval(hero?mint:gold,x,-38,2,3)
    } else {
      rect('#663444',-9,-23,18,13)
      rect('#d38a4f',-8,-22,16,7)
      rect(gold,-2,-17,4,4)
    }
  }
  return Texture.from(canvas)
}

export function atlas() {
  const textures=new Map<string,Texture>()
  function texture(key:string) {
    if(!textures.has(key)) textures.set(key,draw(key))
    return textures.get(key)!
  }
  return {
    texture,
    sprite(key:string) {
      const s=new Sprite(texture(key))
      s.anchor.set(.5,.65)
      s.scale.set(.5)
      return s
    },
    dispose(){for(const t of textures.values()) t.destroy(true)},
  }
}
