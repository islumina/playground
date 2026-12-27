import { Graphics, type Application } from 'pixi.js'
import { still } from '../../src/ui/still'
import { cells, pairs, partner, rocks, x, y, type Place } from './places'
import { directions, interval, type State } from './sim'

const ink = 0x233439, paper = 0xfff5d9
const ground = { meadow:0xc7d8a0, city:0x575568, space:0x202e46 }
const leaf = { meadow:0x24624a, city:0xffce87, space:0x9ecfc1 }
const cx = (p:number) => x(p)*32+16
const cy = (p:number) => y(p)*32+16

function landscape(g:Graphics, place:Place) {
  const sun = place === 'meadow', city = place === 'city'
  g.clear().rect(0,0,640,640).fill(ground[place])
  for (const p of cells) {
    const a = cx(p), b = cy(p)
    if ((x(p)+y(p))%2 === 0) g.rect(a-16,b-16,32,32).fill({ color:paper, alpha:.045 })
    if (sun && p*37%47 < 3) {
      g.moveTo(a-5,b-3).lineTo(a-2,b+3).moveTo(a+2,b+2).lineTo(a+4,b-5).stroke({ color:0xa2bb83,width:2 })
    }
    if (place === 'space' && p*71%97 < 21) g.circle(a+p%17-8,b+p%13-6,p%3*.5+1).fill(0x8597ac)
  }
  for (const p of rocks[place]) {
    const a = cx(p), b = cy(p)
    if (city) {
      g.roundRect(a-16,b-16,32,32,3).fill(0x292d40).roundRect(a-14,b-14,28,20,2).fill(0x927887)
      for (const d of [-10,-2,6]) g.rect(a+d,b+8,4,5).fill((p+d)%3 ? 0xe9b88b : 0x57617b)
    } else {
      g.poly([a-14,b-5,a-5,b-15,a+8,b-12,a+15,b,a+7,b+13,a-10,b+11]).fill(0x8b8996)
      g.circle(a-4,b-5,5).circle(a+5,b+4,3).fill(0x67697c)
    }
  }
  if (place === 'space') {
    for (const [i,pair] of pairs.entries()) for (const p of pair) {
      const a = cx(p), b = cy(p), color = i ? 0xdab4de : 0x89c6db
      g.circle(a,b,13).stroke({ color,width:3 })
      if (i) g.regularPoly(a,b,7,3).fill(color)
      else g.circle(a,b,5).fill(color)
    }
  } else g.rect(2,2,636,636).stroke({ color:sun ? 0x799665 : 0xb39896,width:4 })
}

function fruit(g:Graphics,s:State) {
  if (s.food >= 0) {
    const a = cx(s.food), b = cy(s.food)
    g.circle(a,b+2,11).fill(0xd54838).circle(a-4,b-2,2.5).fill(0xffb19a)
    g.ellipse(a+4,b-10,6,3).fill(s.place === 'meadow' ? ink : 0xb7dca4)
  }
  if (s.gold) g.star(cx(s.gold.at),cy(s.gold.at),5,15,8).fill(0xffcf43).stroke({ color:0xa86921,width:2 })
  if (!s.item) return
  const { at,kind } = s.item, a = cx(at), b = cy(at)
  g.roundRect(a-15,b-15,30,30,7).fill(paper)
  if (kind === 'magnet') {
    g.moveTo(a-7,b-9).lineTo(a-7,b+2).arc(a,b+2,7,Math.PI,0,true).lineTo(a+7,b-9).stroke({ color:ink,width:5 })
  } else if (kind === 'skull') {
    g.circle(a,b-2,10).rect(a-6,b+4,12,7).fill(ink)
    g.circle(a-4,b-2,3).circle(a+4,b-2,3).fill(paper)
  } else {
    g.circle(a-5,b+6,4).circle(a+5,b+6,4).moveTo(a-3,b+3).lineTo(a+8,b-10)
      .moveTo(a+3,b+3).lineTo(a-8,b-10).stroke({ color:ink,width:3 })
  }
}

export function snake(g:Graphics,s:Pick<State,'place' | 'heading' | 'body' | 'tail'>,t:number) {
  const color = leaf[s.place], body = s.body
  const last = body.at(-1)!
  let a = cx(last), b = cy(last)
  g.moveTo(a,b)
  // Follow the original direction of travel so a portal always ends at its exit.
  function link(from:number,to:number,start:number,end:number) {
    const u = cx(from), v = cy(from)
    const jump = Math.abs(cx(to)-u)+Math.abs(cy(to)-v) > 32
    const target = jump ? partner(s.place,to) : to
    const dx = cx(target)-u, dy = cy(target)-v
    const ox = Math.abs(dx)>32 ? Math.sign(dx)*640 : 0
    const oy = Math.abs(dy)>32 ? Math.sign(dy)*640 : 0
    const startX = u+(dx-ox)*start, startY = v+(dy-oy)*start
    const endX = u+(dx-ox)*end, endY = v+(dy-oy)*end
    if (start) g.moveTo(startX,startY)
    g.lineTo(endX,endY)
    if (ox || oy) g.moveTo(startX+ox,startY+oy).lineTo(endX+ox,endY+oy)
    if (target !== to && end >= .5) {
      a = cx(to)
      b = cy(to)
      g.moveTo(a,b)
      return
    }
    a = (endX+640)%640
    b = (endY+640)%640
  }
  if (s.tail >= 0 && s.tail !== last && t < 1) {
    g.moveTo(cx(s.tail),cy(s.tail))
    link(s.tail,last,t,1)
  }
  for (let i=body.length-1;i>0;i--) link(body[i]!,body[i-1]!,0,i === 1 ? t : 1)
  const head = [a,b] as const
  g.stroke({ color,width:23,cap:'round',join:'round' })
  const angle = directions.indexOf(s.heading)*Math.PI/2
  for (const dx of [-640,0,640]) for (const dy of [-640,0,640]) {
    a = head[0]+dx
    b = head[1]+dy
    if (a < -15 || b < -15 || a > 655 || b > 655) continue
    g.circle(a,b,14).fill(color)
    for (const d of [-6,6]) {
      const ex = a+Math.cos(angle)*d+Math.sin(angle)*4, ey = b+Math.sin(angle)*d-Math.cos(angle)*4
      g.circle(ex,ey,4).fill(paper).circle(ex,ey,2.4).fill(ink)
    }
  }
}

export function createView(app:Application, canvas:HTMLCanvasElement) {
  const ground = app.stage.addChild(new Graphics()), pieces = app.stage.addChild(new Graphics())
  let place:Place | undefined
  function resize() {
    const side = canvas.getBoundingClientRect().width
    app.renderer.resize(side,side,devicePixelRatio)
    app.stage.scale.set(app.screen.width/640)
    app.render()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  return {
    show(s:State,alpha:number) {
      if (place !== s.place) landscape(ground,place = s.place)
      pieces.clear()
      fruit(pieces,s)
      const t = still || s.tail < 0 || s.phase !== 'playing' ? 1 : Math.min(1,(s.elapsed+alpha*50)/interval(s.score))
      snake(pieces,s,t)
      app.render()
    },
    dispose() { observer.disconnect() },
  }
}
