import tableUrl from './assets/table.webp'
import { Assets, Container, Geometry, Graphics, Mesh, Shader, Sprite, Texture, type Application } from 'pixi.js'
import { distance, elevation, lamp, project, table } from './camera'
import { corners, digits, frame, inradius, path, rotate, strikes, type Pose } from './die'
import type { Roll } from './sim'

export const throwMs = 1500
const reach = 1.12

const vertex = `#version 300 es
in vec2 aPosition; out vec2 vAt;
uniform mat3 uProjectionMatrix, uWorldTransformMatrix, uTransformMatrix;
void main(){ vAt=aPosition; gl_Position=vec4((uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(aPosition,1.)).xy,0.,1.); }`

const f = (n: number) => n.toFixed(6)
const vec = (v: readonly number[]) => `vec3(${v.map(f).join(',')})`
const faces = Array.from({ length: 5 }, (_, i) => frame(i))
// The die is a rounded solid traced per pixel, so its edges, inlaid digits and reflections are real geometry.
const fragment = `#version 300 es
precision highp float;
in vec2 vAt; out vec4 finalColor;
uniform sampler2D uDigits;
uniform vec3 uCentre; uniform vec4 uTurn; uniform vec3 uBase, uVein, uInk; uniform float uPixel, uTens;
const vec3 N[5]=vec3[5](${faces.map(v => vec(v.n)).join(',')});
const vec3 L=normalize(${vec(lamp)});
const float R=${f(inradius)}, K=.040, S=${f(Math.sin(elevation))}, C=${f(Math.cos(elevation))}, D=${f(distance)};
vec3 spin(vec4 q,vec3 v){ vec3 t=2.*cross(q.xyz,v); return v+q.w*t+cross(q.xyz,t); }
float shape(vec3 p,out vec3 n){ float sum=0.; n=vec3(0); for(int i=0;i<5;i++){ float d=dot(p,N[i]); float w=exp((abs(d)-R)/K); sum+=w; n+=N[i]*sign(d)*w; } n=normalize(n); return K*log(sum)+.006; }
float hash(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x),g=fract(x); g=g*g*(3.-2.*g);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),g.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),g.x),g.y),
    mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),g.x),mix(hash(i+vec3(0,1,1)),hash(i+1.),g.x),g.y),g.z); }
vec3 room(vec3 d){ // what a polished face mirrors: a warm softbox, a cool window, the dim room, the felt below
  vec3 c=mix(vec3(.05,.042,.038),vec3(.17,.15,.14),smoothstep(-.1,1.,d.z));
  vec3 a=normalize(cross(L,vec3(0,0,1))),b=cross(L,a); float u=abs(dot(d,a)),v=abs(dot(d,b));
  c+=vec3(1.,.9,.76)*5.*smoothstep(.30,.22,u)*smoothstep(.22,.15,v)*step(0.,dot(d,L));
  c+=vec3(.42,.52,.66)*.9*smoothstep(.72,.95,dot(d,normalize(vec3(.8,-.3,.5))));
  c+=vec3(1.,.93,.82)*3.2*smoothstep(-.35,.25,d.x)*smoothstep(.35,.75,d.y)*smoothstep(.2,.6,d.z);
  return mix(c,vec3(.02,.045,.05),smoothstep(.05,-.25,d.z)); }
float tex(vec2 at){ return textureLod(uDigits,at,max(0.,log2(uPixel*250.))).a; }
vec3 aces(vec3 x){ return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){
  vec3 fwd=vec3(0,C,-S), up=vec3(0,S,C), eye=-fwd*D, ray=normalize(fwd*D+vec3(vAt.x,0,0)-up*vAt.y);
  vec4 inv=vec4(-uTurn.xyz,uTurn.w);
  vec3 o=spin(inv,eye-uCentre), d=spin(inv,ray), n;
  float b=dot(o,d), disc=b*b-dot(o,o)+${f(reach * reach)}; if(disc<0.) discard;
  float t=-b-sqrt(disc), far=-b+sqrt(disc), near=1e3, at=t, h=0.;
  for(int i=0;i<40;i++){ h=shape(o+d*t,n); if(h<near){ near=h; at=t; } if(h<.0008||t>far) break; t+=h; }
  float cover=clamp(1.-near/(uPixel*1.2),0.,1.); if(cover<=0.) discard;
  vec3 p=o+d*at; shape(p,n);
  int face=0; float best=-1.; for(int i=0;i<5;i++){ float k=abs(dot(p,N[i])); if(k>best){ best=k; face=i; } }
  float side=sign(dot(p,N[face])); vec3 nn=N[face]*side, pole=vec3(0,0,side);
  vec3 v=normalize(pole-nn*dot(pole,nn)), u=cross(v,nn);
  vec2 q=vec2(dot(p,u),-dot(p,v)-.17)/(uTens>.5?vec2(.80,.80):vec2(.74,.74)); float index=float(face)+(side>0.?0.:5.);
  float ink=0.; vec3 m=n;
  if(max(abs(q.x),abs(q.y))<.5){ vec2 cell=(vec2(index,uTens)+q+.5)/vec2(10.,2.); vec2 e=vec2(.0009,.0045);
    ink=tex(cell);
    float gx=tex(cell+vec2(e.x,0))-tex(cell-vec2(e.x,0)), gy=tex(cell+vec2(0,e.y))-tex(cell-vec2(0,e.y));
    m=normalize(n+(u*gx-v*gy)*.42); }
  vec3 s=p*2.1+uTens*7.; s+=1.7*(noise(s*1.1)-.5); float swirl=noise(s*vec3(1.,1.,2.3))*.65+noise(s*3.1)*.35;
  float vein=smoothstep(.10,.0,abs(swirl-.5))*.75+.35*smoothstep(.35,.75,swirl);
  vec3 base=mix(uBase,uVein,vein);
  vec3 w=spin(uTurn,m), g=spin(uTurn,n), pos=uCentre+spin(uTurn,p);
  float height=pos.z, open=mix(.30,1.,smoothstep(-.6,.5,g.z))*mix(.45,1.,smoothstep(0.,.9,height));
  float wrap=max(0.,(dot(w,L)+.22)/1.22), facing=max(dot(w,-ray),0.), fres=.04+.96*pow(1.-facing,5.);
  vec3 lit=vec3(1.,.87,.70)*2.7*wrap+vec3(.30,.31,.34)*open+vec3(.03,.10,.11)*(1.-open);
  float thin=pow(1.-facing,2.2)*.35;                                   // light leaking through resin near the edge
  vec3 c=mix(base*lit*(1.+thin),uInk*lit*.95,ink);
  vec3 r=reflect(ray,w); c+=room(r)*fres*(1.-.75*ink)*mix(.3,1.,open);
  c+=vec3(1.,.9,.76)*pow(max(dot(r,L),0.),90.)*.5*(1.-.6*ink);
  finalColor=vec4(pow(aces(c*.92),vec3(1./2.2)),1.)*cover;
}`

/** Ten faces across, ones above tens. */
function numerals() {
  const cell = 192, canvas = document.createElement('canvas')
  canvas.width = cell * 10
  canvas.height = cell * 2
  const pen = canvas.getContext('2d')!
  pen.textAlign = 'center'
  pen.textBaseline = 'alphabetic'
  pen.lineWidth = 5
  pen.lineJoin = 'round'
  for (const [i, digit] of digits.entries()) for (const tens of [0, 1]) {
    const text = digit + (tens ? '0' : ''), size = tens ? 118 : 160
    pen.font = size + 'px Forum'
    const box = pen.measureText(text)
    const x = (i + .5) * cell, y = (tens + .5) * cell + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2
    pen.fillText(text, x, y)
    pen.strokeText(text, x, y)
    // As on a real die, a bar tells 6 from 9.
    if (!tens && (digit === 6 || digit === 9)) pen.fillRect(x - 26, y + 11, 52, 9)
  }
  return Texture.from({ resource: canvas, autoGenerateMipmaps: true, scaleMode: 'linear' })
}

function createDie(tens: 0 | 1, atlas: Texture, colours: { base: number[], vein: number[], ink: number[] }) {
  const size = reach * 1.2
  const position = new Float32Array(8)
  const geometry = new Geometry({ attributes: { aPosition: position }, indexBuffer: [0, 1, 2, 0, 2, 3] })
  const shader = Shader.from({
    gl: { vertex, fragment },
    resources: {
      uDigits: atlas.source, uDigitsSampler: atlas.source.style,
      die: {
        uCentre: { value: new Float32Array(3), type: 'vec3<f32>' }, uTurn: { value: new Float32Array(4), type: 'vec4<f32>' },
        uBase: { value: new Float32Array(colours.base), type: 'vec3<f32>' }, uVein: { value: new Float32Array(colours.vein), type: 'vec3<f32>' },
        uInk: { value: new Float32Array(colours.ink), type: 'vec3<f32>' },
        uPixel: { value: .01, type: 'f32' }, uTens: { value: tens, type: 'f32' },
      },
    },
  })
  const mesh = new Mesh({ geometry, shader })
  const uniforms = shader.resources.die.uniforms as { uCentre: Float32Array, uTurn: Float32Array, uPixel: number }
  return { mesh, dispose() { mesh.destroy(); shader.destroy(); geometry.destroy(true) }, place({ x, y, z, q }: Pose, pixel: number) {
    const at = project(x, y, z), r = size * at.k
    position.set([at.x - r, at.y - r, at.x + r, at.y - r, at.x + r, at.y + r, at.x - r, at.y + r])
    geometry.getBuffer('aPosition').update()
    uniforms.uCentre.set([x, y, z])
    uniforms.uTurn.set(q)
    uniforms.uPixel = pixel
  } }
}

type Point = readonly [number, number]
export function hull(points: Point[]) {
  const sorted = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: Point[]) => {
    const out: Point[] = []
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out.at(-2)!, out.at(-1)!]
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break
        out.pop()
      }
      out.push(p)
    }
    return out.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.reverse())]
}

// Twenty directions across the lamp and sixteen across the room. Their overlap gives a soft
// edge that tightens where the die touches the felt.
const rays: { x: number, y: number, alpha: number }[] = []
for (let i = 0; i < 20; i++) {
  const a = i * 2.39996, r = .17 * Math.sqrt((i + .5) / 20)
  rays.push({ x: -lamp[0] / lamp[2] + Math.cos(a) * r, y: -lamp[1] / lamp[2] + Math.sin(a) * r, alpha: .052 })
}
for (let i = 0; i < 16; i++) {
  const a = i * 2.39996, r = 1.5 * Math.sqrt((i + .5) / 16)
  rays.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, alpha: .032 })
}

export interface Rect { x: number, y: number, width: number, height: number }

export async function createView(app: Application) {
  const [picture] = await Promise.all([Assets.load<Texture>(tableUrl), document.fonts.load('100px Forum', '0123456789')])
  const world = new Container()
  // Mirrored copies continue the grain, so the desk also fills windows wider than the picture.
  const desk = new Container()
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
    const part = new Sprite({ texture: picture, anchor: .5, x: i * table.size, y: j * table.size })
    part.setSize(table.size)
    if (i) part.scale.x *= -1
    if (j) part.scale.y *= -1
    desk.addChild(part)
  }
  const shade = new Graphics()
  const felt = new Graphics().poly(Array.from({ length: 96 }, (_, i) => {
    const a = i / 48 * Math.PI, r = table.radius + .06
    return project(Math.cos(a) * r, Math.sin(a) * r, 0)
  })).fill(0xffffff)
  shade.mask = felt
  const atlas = numerals()
  const dice = [
    createDie(1, atlas, { base: [.60, .50, .35], vein: [.44, .33, .20], ink: [.035, .028, .026] }),
    createDie(0, atlas, { base: [.135, .008, .012], vein: [.034, .002, .006], ink: [.92, .70, .36] }),
  ] as const
  world.addChild(desk, felt, shade, dice[0].mesh, dice[1].mesh)
  app.stage.addChild(world)

  let paths = [path(0, 0, 7), path(0, 1, 3)] as const
  let time = 1, scale = 1, disposed = false
  function draw() {
    if (disposed) return
    const poses = paths.map(p => p(time))
    shade.clear()
    for (const { x, y, z, q } of poses) {
      const points = corners.map(c => rotate(q, c))
      for (const ray of rays) {
        const flat = hull(points.map(c => {
          const h = Math.max(0, c[2] + z), at = project(x + c[0] * .965 + ray.x * h, y + c[1] * .965 + ray.y * h, 0)
          return [at.x, at.y] as const
        }))
        shade.poly(flat.flat()).fill({ color: 0x01080a, alpha: ray.alpha * Math.max(.25, 1 - Math.max(0, z - inradius) * .22) })
      }
    }
    const pixel = 1 / (scale * app.renderer.resolution)
    poses.forEach((pose, i) => dice[i]!.place(pose, pixel))
    // The nearer die covers the farther one.
    const front = poses[0]!.y < poses[1]!.y ? 0 : 1
    world.setChildIndex(dice[front].mesh, 4)
    app.render()
  }
  return {
    layout(screen: Rect, area: Rect) {
      app.renderer.resize(screen.width, screen.height)
      const wide = (table.radius + 1.15) * 2, tall = wide * Math.sin(elevation) + .5
      scale = Math.min(area.width / wide, area.height / tall)
      world.scale.set(scale)
      world.position.set(area.x + area.width / 2, area.y + area.height / 2 - .1 * scale)
      draw()
    },
    start(seed: number, { result }: Roll) {
      paths = [path(seed, 0, Math.floor(result / 10)), path(seed, 1, result % 10)]
      time = 0
    },
    /** Advances the throw. Returns how many strikes were passed and whether the dice have come to rest. */
    advance(ms: number) {
      const before = time
      time = Math.min(1, time + ms / throwMs)
      return { hits: strikes.filter(s => s > before && s <= time).length, still: time === 1 }
    },
    finish() { time = 1 },
    draw,
    dispose() {
      disposed = true
      for (const die of dice) die.dispose()
      atlas.destroy(true)
    },
  }
}
