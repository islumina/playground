import { afterEach, expect, expectTypeOf, test, vi } from 'vitest'
import { createInput, type Frame } from './index'
import { decoder, machine } from './state'

test('edges count sources, preserve order and keep taps for one sample', () => {
  const change = vi.fn()
  const s = machine(change)
  s.set('key/A', 'left')
  s.set('key/A', 'left')
  s.set('pointer/1', 'jump')
  s.set('key/ArrowLeft', 'left')
  s.set('key/A')
  expect(s.sample()).toEqual({ held:['left','jump'], pressed:['left','jump'] })
  s.set('key/ArrowLeft')
  s.set('key/A', 'left')
  s.set('pointer/2', 'right')
  s.set('pointer/2')
  expect(JSON.parse(JSON.stringify(s.sample()))).toEqual({ held:['jump','left'], pressed:['left','right'] })
  expect(s.sample()).toEqual({ held:['jump','left'], pressed:[] })
  expect(change.mock.calls).toEqual([['left',true],['jump',true],['left',false],['left',true],['right',true],['right',false]])
})

test('following a pointer changes action and reset forgets unread presses', () => {
  const change = vi.fn()
  const s = machine(change)
  s.set('p','up')
  s.set('p','down')
  s.reset()
  s.reset()
  expect(change.mock.calls).toEqual([['up',true],['up',false],['down',true],['down',false]])
  expect(s.sample()).toEqual({ held:[], pressed:[] })
})

test('repeat requires a held source and opt-in, including after blur', () => {
  const change = vi.fn()
  const s = machine<string>(change,['up'])
  s.set('key/W','up')
  s.set('key/A','left')
  s.sample()
  s.set('key/W','up',true)
  s.set('key/A','left',true)
  expect(s.sample().pressed).toEqual([])
  s.reset()
  s.set('key/W','up',true)
  expect(s.sample().held).toEqual([])
  expect(change.mock.calls).toEqual([['up',true],['left',true],['up',true],['up',false],['left',false]])
})

const device = (axes: number[] = [], ...buttons: number[]) => ({
  mapping:'standard', axes, buttons:Array.from({length:16}, (_,i) => ({ pressed:buttons.includes(i) })),
})

test('all standard buttons in index order, ignoring missing and non-standard devices', () => {
  const names = 'south east west north lb rb lt rt select start l3 r3 up down left right'.split(' ')
  const s = machine<string>()
  const poll = decoder(Object.fromEntries(names.map(n => [n,n])), s.set)
  const all = device([], ...names.keys())
  poll([null, {...all,mapping:''}, {...all,connected:false}])
  expect(s.sample().held).toEqual([])
  poll([null,all])
  expect(s.sample().held).toEqual(names)
  poll([])
  expect(s.sample().held).toEqual([])
})

test('stick hysteresis is independent per axis and includes both boundaries', () => {
  const s = machine<string>()
  const poll = decoder({'right':'r','left':'l','up':'u','down':'d'}, s.set)
  const at = (...axes: number[]) => { poll([device(axes)]); return s.sample().held }
  expect(at(.5,-.5)).toEqual([])
  expect(at(.51,-.8)).toEqual(['r','u'])
  expect(at(.35,-.4)).toEqual(['r','u'])
  expect(at(.34,-.35)).toEqual(['u'])
  expect(at(.4,-.34)).toEqual([])
  expect(at(-1,1)).toEqual(['l','d'])
  expect(at()).toEqual([])
})

test('the D-pad and stick hold the same direction independently', () => {
  const change = vi.fn(), s = machine(change)
  const poll = decoder({right:'go'}, s.set)
  poll([device([1])])
  poll([device([1],15)])
  poll([device([0],15)])
  poll([device([1],15)])
  poll([device([.4])])
  expect(s.sample()).toEqual({held:['go'],pressed:['go']})
  poll([device([.34])])
  expect(change.mock.calls).toEqual([['go',true],['go',false]])
  poll([device([.4],15)])
  poll([device([.4])])
  expect(s.sample().held).toEqual([])
})

test('two pads and two controls share an action until the last unplug', () => {
  const change = vi.fn(), s = machine(change)
  const poll = decoder({south:'go',rt:'go'}, s.set)
  poll([device([],0,7), device([],0)])
  poll([device([],7), null])
  poll([device([],0)])
  expect(change.mock.calls).toEqual([['go',true]])
  poll([])
  expect(change.mock.calls.at(-1)).toEqual(['go',false])
})

afterEach(() => vi.unstubAllGlobals())

function browser() {
  let now = 0
  vi.stubGlobal('performance',{now:() => now})
  const frames = new Map<number, FrameRequestCallback>()
  let id = 0
  const pads = vi.fn((): (ReturnType<typeof device> | null)[] => [device()])
  vi.stubGlobal('navigator', { getGamepads:pads })
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('document', Object.assign(new EventTarget(), {hidden:false}))
  vi.stubGlobal('HTMLElement', class {})
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { frames.set(++id,fn); return id })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  const tick = (time = now) => {
    now = time
    for (const [id,fn] of [...frames]) { frames.delete(id); fn(now) }
  }
  return { pads, frames, tick }
}

test('existing pad, sample and frame polling, reset, hidden, disconnect and disposal', () => {
  const { pads, frames, tick } = browser()
  const change = vi.fn()
  const input = createInput({keys:{KeyA:'left'},pad:{south:'jump','left':'left'},change})
  expectTypeOf(input.sample()).toEqualTypeOf<Frame<'left'|'jump'>>()
  expect(frames.size).toBe(1)
  pads.mockReturnValue([device([-1],0)])
  tick()
  expect(change.mock.calls).toEqual([['jump',true],['left',true]])
  input.reset()
  pads.mockReturnValue([device([-.4],0)])
  expect(input.sample()).toEqual({held:[],pressed:[]})
  pads.mockReturnValue([device()])
  tick()
  pads.mockReturnValue([device([],0)])
  expect(input.sample().pressed).toEqual(['jump'])
  Object.assign(document,{hidden:true})
  document.dispatchEvent(new Event('visibilitychange'))
  Object.assign(document,{hidden:false})
  expect(input.sample().held).toEqual([])
  pads.mockReturnValue([])
  tick()
  expect(frames.size).toBe(0)
  pads.mockReturnValue([device([],0)])
  window.dispatchEvent(new Event('gamepadconnected'))
  expect(input.sample().held).toEqual(['jump'])
  input.dispose()
  input.dispose()
  window.dispatchEvent(new Event('gamepadconnected'))
  expect(frames.size).toBe(0)
  expect(input.sample()).toEqual({held:[],pressed:[]})
})

test('missing or denied gamepads do not leave frames or buttons', () => {
  const { pads, frames } = browser()
  pads.mockReturnValue([device([],0)])
  const input = createInput({keys:{}, pad:{south:'jump'}})
  expect(input.sample().held).toEqual(['jump'])
  pads.mockImplementation(() => { throw Error('denied') })
  expect(input.sample().held).toEqual([])
  vi.stubGlobal('navigator', {})
  expect(input.sample().held).toEqual([])
  expect(frames.size).toBe(0)
  input.dispose()
})

test('modified downs, modified ups, Meta recovery, blur and repeat', () => {
  browser().pads.mockReturnValue([])
  const input = createInput({ keys:{KeyA:'a',KeyB:'b'},pad:{},repeat:['a'] })
  const send = (code: string, type = 'keydown', props: KeyboardEventInit = {}) =>
    !window.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{code,...props}))
  for (const modifier of ['ctrlKey','altKey','metaKey']) {
    expect(send('KeyA','keydown',{[modifier]:true})).toBe(false)
    expect(send('KeyA')).toBe(true)
    expect(send('KeyA','keyup',{[modifier]:true})).toBe(true)
    expect(input.sample().held).toEqual([])
  }
  send('KeyA')
  send('KeyB')
  send('MetaLeft','keyup')
  expect(input.sample().held).toEqual([])
  send('KeyA')
  window.dispatchEvent(new Event('blur'))
  send('KeyA','keydown',{repeat:true})
  expect(input.sample()).toEqual({held:[],pressed:[]})
  send('KeyA','keyup')
  send('KeyA')
  expect(input.sample().held).toEqual(['a'])
  input.dispose()
  expect(send('KeyB')).toBe(false)
})

test('touch follows captured pointers, clamps coordinates and restores handlers and style', () => {
  browser().pads.mockReturnValue([])
  const input = createInput({keys:{KeyA:'left',KeyD:'right'},pad:{}})
  const node = Object.assign(new EventTarget(), {
    style:{touchAction:'pan-y'}, setPointerCapture:vi.fn(),
    getBoundingClientRect:() => ({left:10,top:20,width:100,height:20}),
  })
  const pick = vi.fn((x: number) => x === 0 ? undefined : x < 0 ? 'left' as const : 'right' as const)
  const attach = input.touch(pick,{follow:true})
  const cleanup = attach(node as unknown as HTMLElement)
  const send = (type: string, pointerId: number, clientX = 60, button = 0) =>
    (type === 'pointerdown' || type === 'pointermove' ? node : window).dispatchEvent(Object.assign(new Event(type),{pointerId,clientX,clientY:25,button}))
  expect(node.style.touchAction).toBe('none')
  expect(node.dispatchEvent(new Event('contextmenu',{cancelable:true}))).toBe(false)
  send('pointerdown',1,10,2)
  send('pointermove',1,10)
  expect(pick).not.toHaveBeenCalled()
  send('pointerdown',1,10)
  expect(node.setPointerCapture).toHaveBeenCalledWith(1)
  expect(pick).toHaveBeenCalledWith(-1,-.5,undefined)
  send('pointermove',1,210)
  expect(pick).toHaveBeenCalledWith(1,-.5,'left')
  expect(input.sample()).toEqual({held:['right'],pressed:['left','right']})
  send('pointermove',1)
  expect(input.sample().held).toEqual([])
  send('pointermove',1,10)
  send('pointerdown',2,10)
  send('lostpointercapture',1)
  expect(input.sample().held).toEqual(['left'])
  send('pointercancel',2)
  expect(input.sample().held).toEqual([])
  send('pointerdown',1,10)
  input.reset()
  send('pointermove',1,10)
  expect(input.sample().held).toEqual([])
  send('pointerdown',2,10)
  cleanup?.()
  expect(input.sample().held).toEqual([])
  expect(node.style.touchAction).toBe('pan-y')
  attach(node as unknown as HTMLElement)
  input.dispose()
  send('pointerdown',3,10)
  expect(node.style.touchAction).toBe('pan-y')
  expect(node.dispatchEvent(new Event('contextmenu',{cancelable:true}))).toBe(true)
  expect(input.sample().held).toEqual([])
})

const empty = {held:[], pressed:[]}
function key(code: string, props: object = {}, type = 'keydown') {
  const event = Object.assign(new Event(type, {cancelable:true}), {code, repeat:false}, props)
  window.dispatchEvent(event)
  return event.defaultPrevented
}
function pointTarget(left = 0) {
  const node = Object.assign(new EventTarget(), {
    style:{touchAction:''}, setPointerCapture() {},
    getBoundingClientRect:() => ({left,top:0,width:2,height:2}),
  })
  return {
    element:node as unknown as HTMLElement,
    moveTo(x: number) { left = x },
    send(type: string, pointerId: number, clientX = 0) {
      const target = type === 'pointerdown' || type === 'pointermove' ? node : window
      target.dispatchEvent(Object.assign(new Event(type), {button:0,pointerId,clientX,clientY:0}))
    },
  }
}
test('a captured pointer slides only between attached following buttons', () => {
  browser()
  const input = createInput({keys:{KeyA:'left',KeyD:'right',Space:'jump'},pad:{}})
  const left = pointTarget(), right = pointTarget(4), jump = pointTarget(8)
  const remove = input.touch('left',{follow:true})(left.element)
  input.touch('right',{follow:true})(right.element)
  input.touch('jump')(jump.element)
  right.send('pointerdown',1,5)
  expect(input.sample().held).toEqual(['right'])
  right.send('pointermove',1,1)
  expect(input.sample()).toEqual({held:['left'],pressed:['left']})
  right.send('pointermove',1,3)
  right.send('pointermove',1,9)
  expect(input.sample()).toEqual({held:['left'],pressed:[]})
  right.send('pointermove',1,5)
  left.moveTo(12)
  right.send('pointermove',1,1)
  expect(input.sample().held).toEqual(['right'])
  right.send('pointermove',1,13)
  expect(input.sample().held).toEqual(['left'])
  right.send('pointermove',1,5)
  remove?.()
  right.send('pointermove',1,13)
  expect(input.sample().held).toEqual(['right'])
  right.send('pointerup',1)
  jump.send('pointerdown',2,9)
  jump.send('pointermove',2,5)
  expect(input.sample().held).toEqual(['jump'])
  input.dispose()
})

test('only the latest repeatable pad control repeats, once per poll at most', () => {
  const { pads, tick } = browser()
  const change = vi.fn()
  const input = createInput({keys:{},pad:{west:'undo',north:'redo',south:'next'},repeat:['undo','redo'],change})
  function at(time: number, ...buttons: number[]) {
    pads.mockReturnValue([device([],...buttons)])
    tick(time)
  }
  at(0,2)
  expect(input.sample().pressed).toEqual(['undo'])
  at(399,2)
  expect(change).toHaveBeenCalledTimes(1)
  at(400,2)
  at(499,2)
  expect(change).toHaveBeenCalledTimes(2)
  at(500,2)
  at(1500,2)
  at(1501,2)
  expect(change.mock.calls).toEqual(Array(4).fill(['undo',true]))
  expect(input.sample()).toEqual({held:['undo'],pressed:[]})
  at(1550,2,3)
  at(1949,2,3,0)
  at(1950,2,3,0)
  at(2050,2,0)
  at(3000,2,0)
  expect(change.mock.calls.slice(4)).toEqual([['redo',true],['next',true],['redo',true],['redo',false]])
  at(3100,2,3)
  at(3499,2,3)
  expect(change.mock.calls.slice(8)).toEqual([['redo',true],['next',false]])
  at(3500,2,3)
  expect(change.mock.calls.at(-1)).toEqual(['redo',true])
  input.dispose()
})

for (const stop of ['reset','blur','disconnect','dispose'] as const) test(`pad repeat stops on ${stop}`, () => {
  const { pads, tick } = browser()
  const change = vi.fn()
  const input = createInput({keys:{},pad:{left:'left'},repeat:['left'],change})
  pads.mockReturnValue([device([-1])])
  tick()
  expect(input.sample()).toEqual({held:['left'],pressed:['left']})
  tick(400)
  if (stop === 'disconnect') {
    pads.mockReturnValue([null])
    window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'),{gamepad:{index:0}}))
  } else if (stop === 'blur') {
    window.dispatchEvent(new Event('blur'))
    window.dispatchEvent(new Event('focus'))
  } else input[stop]()
  tick(1000)
  tick(2000)
  expect(input.sample()).toEqual(empty)
  expect(change.mock.calls).toEqual([['left',true],['left',true],['left',false]])
  input.dispose()
})

test('touch never repeats and keyboard repeat comes from keydown', () => {
  const { tick } = browser()
  const change = vi.fn(), target = pointTarget()
  const input = createInput({keys:{KeyA:'a',KeyB:'b'},pad:{},repeat:['a','b'],change})
  input.touch('b')(target.element)
  target.send('pointerdown',1)
  key('KeyA')
  tick(1000)
  key('KeyA',{repeat:true})
  expect(change.mock.calls).toEqual([['b',true],['a',true],['a',true]])
  input.dispose()
})

function setup() {
  const { pads, tick } = browser()
  const edges: string[] = []
  const input = createInput({
    keys:{Space:'jump',KeyJ:'fire',KeyA:'left'}, pad:{south:'jump'},
    change(action, down) { edges.push((down ? '+' : '-') + action) },
  })
  function button(action: 'fire'|'jump') {
    const { element, send } = pointTarget()
    return { send, remove:input.touch(action)(element) }
  }
  function pad(down: boolean) {
    pads.mockReturnValue([down ? device([],0) : device()])
    tick()
  }
  return { input, button, edges, pad, pads }
}

for (const stop of ['reset','dispose'] as const) {
  test(`F1 ${stop} on release cancels the following pointer action`, () => {
    browser()
    const target = pointTarget()
    const changes: string[] = []
    const input = createInput({ keys:{KeyA:'a',KeyB:'b'}, pad:{}, change(action,down) {
      changes.push(action)
      if (!down) input[stop]()
    } })
    input.touch(x => x < 0 ? 'a' : 'b',{follow:true})(target.element)
    target.send('pointerdown',1)
    target.send('pointermove',1,2)
    expect(changes).toEqual(['a','a'])
    expect(input.sample()).toEqual(empty)
  })
  test(`F2 ${stop} cancels the rest of a pad batch`, () => {
    const { pads } = browser()
    const changes: string[] = []
    const input = createInput({keys:{},pad:{south:'a',east:'b'},change(action,down) {
      changes.push(action)
      if (down) input[stop]()
    }})
    pads.mockReturnValue([device([],0,1)])
    expect(input.sample()).toEqual(empty)
    expect(changes).toEqual(['a','a'])
  })
  test(`${stop} during lost key recovery cancels the new press`, () => {
    browser()
    const input = createInput({keys:{KeyA:'a'},pad:{},change(_,down) {
      if (!down) input[stop]()
    }})
    key('KeyA')
    key('KeyA')
    expect(input.sample()).toEqual(empty)
  })
}

test('F6 replacement at the same index starts with fresh buttons and stick', () => {
  const { pads } = browser()
  const change = vi.fn()
  const input = createInput({keys:{},pad:{south:'go',east:'stay','right':'right'},change})
  pads.mockReturnValue([device([],1),device([1],0)])
  input.sample()
  change.mockClear()
  pads.mockReturnValue([device([],1),device([.4],0)])
  window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'),{gamepad:{index:1}}))
  expect(input.sample()).toEqual({held:['stay','go'],pressed:['go']})
  expect(change.mock.calls).toEqual([['go',false],['right',false],['go',true]])
})

test('F9 track changes while blurred until focus, even without initial focus', () => {
  const { input, pad, edges } = setup()
  pad(true)
  window.dispatchEvent(new Event('blur'))
  pad(false)
  pad(true)
  expect(input.sample()).toEqual(empty)
  window.dispatchEvent(new Event('focus'))
  expect(input.sample()).toEqual(empty)
  pad(false)
  pad(true)
  expect(edges).toEqual(['+jump','-jump','+jump'])
})

test('D1 one tap between samples survives once', () => {
  const { input } = setup()
  key('Space')
  key('Space',{},'keyup')
  expect(input.sample()).toEqual({held:[],pressed:['jump']})
  expect(input.sample()).toEqual(empty)
})

test('D1 release and press again before the next sample', () => {
  const { input, edges } = setup()
  key('Space')
  input.sample()
  key('Space',{},'keyup')
  key('Space')
  expect(input.sample()).toEqual({held:['jump'],pressed:['jump']})
  expect(edges).toEqual(['+jump','-jump','+jump'])
})

test('D1 only the first sample in a frame sees the pad press', () => {
  const { input, pad } = setup()
  pad(true)
  expect(Array.from({length:3}, () => input.sample().pressed)).toEqual([['jump'],[],[]])
})

test('D1 an unsampled pad tap survives later frames', () => {
  const { input, pad } = setup()
  pad(true)
  pad(false)
  pad(false)
  expect(input.sample()).toEqual({held:[],pressed:['jump']})
})

test('D2 the last source releases the action', () => {
  const { input, pad, edges } = setup()
  key('Space')
  pad(true)
  key('Space',{},'keyup')
  expect(input.sample().held).toEqual(['jump'])
  pad(false)
  expect(edges).toEqual(['+jump','-jump'])
})

test('D2 cancelling pointer 1 leaves 10 alone', () => {
  const { input, button } = setup()
  const jump = button('jump')
  jump.send('pointerdown',1)
  button('fire').send('pointerdown',10)
  jump.send('pointercancel',1)
  expect(input.sample().held).toEqual(['fire'])
})

test('D2 two fingers share a button and one set of window listeners', () => {
  const { input, button } = setup()
  const listen = vi.spyOn(window,'addEventListener')
  const jump = button('jump')
  button('fire')
  expect(listen).not.toHaveBeenCalled()
  jump.send('pointerdown',1)
  jump.send('pointerdown',2)
  jump.send('pointerup',1)
  expect(input.sample().held).toEqual(['jump'])
  jump.send('lostpointercapture',2)
  expect(input.sample().held).toEqual([])
})

for (const type of ['blur','pagehide']) test(`D3 ${type} releases all sources once`, () => {
  const { input, button, pad, edges } = setup()
  key('KeyA')
  button('fire').send('pointerdown',1)
  pad(true)
  input.sample()
  window.dispatchEvent(new Event(type))
  window.dispatchEvent(new Event(type))
  expect(input.sample()).toEqual(empty)
  expect(edges).toEqual(['+left','+fire','+jump','-left','-fire','-jump'])
})

test('D3 only hidden visibility releases', () => {
  const { input } = setup()
  key('KeyA')
  document.dispatchEvent(new Event('visibilitychange'))
  expect(input.sample().held).toEqual(['left'])
  Object.assign(document,{hidden:true})
  document.dispatchEvent(new Event('visibilitychange'))
  expect(input.sample()).toEqual(empty)
})

for (const lost of ['blur','reset']) test(`D3 ${lost} ignores repeats and accepts a fresh down without up`, () => {
  const { input, pad } = setup()
  key('Space')
  pad(true)
  if (lost === 'reset') input.reset()
  else window.dispatchEvent(new Event('blur'))
  window.dispatchEvent(new Event('focus'))
  key('Space',{repeat:true})
  pad(true)
  expect(input.sample()).toEqual(empty)
  key('Space')
  expect(input.sample().pressed).toEqual(['jump'])
  key('Space',{},'keyup')
  pad(false)
  pad(true)
  expect(input.sample().pressed).toEqual(['jump'])
})

test('D3 cancelled pointer id can press again', () => {
  const { input, button } = setup()
  const jump = button('jump')
  jump.send('pointerdown',1)
  jump.send('pointercancel',1)
  input.sample()
  jump.send('pointerdown',1)
  expect(input.sample().pressed).toEqual(['jump'])
})

for (const gone of [[],[null]]) test(`D3 unplug ${JSON.stringify(gone)} keeps keyboard and permits reconnect`, () => {
  const { input, pads, pad } = setup()
  key('KeyA')
  pad(true)
  input.sample()
  pads.mockReturnValue(gone)
  expect(input.sample().held).toEqual(['left'])
  pad(false)
  pad(true)
  expect(input.sample().pressed).toEqual(['jump'])
})

test('D3 reset drops unread taps', () => {
  const { input } = setup()
  key('Space')
  input.reset()
  expect(input.sample()).toEqual(empty)
})

test('D3 detach releases the button and disposal releases the keyboard', () => {
  const { input, button, edges } = setup()
  const fire = button('fire')
  fire.send('pointerdown',1)
  key('KeyA')
  fire.remove?.()
  expect(input.sample().held).toEqual(['left'])
  input.dispose()
  expect(input.sample()).toEqual(empty)
  expect(edges).toEqual(['+fire','+left','-fire','-left'])
})

test('D4 missing keyup gives a release and fresh press', () => {
  const { input, edges } = setup()
  key('KeyJ')
  input.sample()
  key('KeyJ')
  expect(input.sample()).toEqual({held:['fire'],pressed:['fire']})
  expect(edges).toEqual(['+fire','-fire','+fire'])
})

test('D4 Meta release recovers lost keyups', () => {
  const { input } = setup()
  key('KeyJ')
  key('MetaLeft',{metaKey:true})
  key('MetaLeft',{},'keyup')
  expect(input.sample().held).toEqual([])
})

test('D4 F8 shortcuts, composing, typing and unbound codes stay with the browser', () => {
  const { input } = setup()
  for (const props of [{metaKey:true},{ctrlKey:true},{altKey:true},{isComposing:true}])
    expect(key('Space',props)).toBe(false)
  expect(key('KeyQ')).toBe(false)
  expect(key('')).toBe(false)
  const typing = Object.assign(new Event('keydown',{cancelable:true}),{code:'Space'})
  Object.defineProperty(typing,'target',{value:Object.assign(new HTMLElement(),{
    matches:(selector: string) => selector.includes('textarea'),
  })})
  expect(window.dispatchEvent(typing)).toBe(true)
  expect(input.sample()).toEqual(empty)
  expect(key('Space')).toBe(true)
  expect(key('Space',{repeat:true})).toBe(true)
})

test('F8 physical key with code 229 still works and composing keyup releases', () => {
  const { input } = setup()
  expect(key('Space',{keyCode:229})).toBe(true)
  expect(input.sample().held).toEqual(['jump'])
  key('Space',{isComposing:true},'keyup')
  expect(input.sample().held).toEqual([])
})

for (const code of ['ControlLeft','ControlRight','AltLeft','AltRight','MetaLeft','MetaRight'])
  test(`D4 rejects ${code}`, () => {
    browser()
    expect(() => createInput({keys:{[code]:'go'},pad:{}})).toThrow(TypeError)
  })

test('D5 fresh JSON frames retain press order', () => {
  const { input } = setup()
  key('KeyA')
  key('Space')
  const first = input.sample()
  const saved = {held:['left','jump'],pressed:['left','jump']}
  expect(JSON.parse(JSON.stringify(first))).toEqual(saved)
  key('KeyA',{},'keyup')
  expect(input.sample()).toEqual({held:['jump'],pressed:[]})
  expect(first).toEqual(saved)
})

test('D5 callbacks precede sampling and stop on disposal', () => {
  const { input, edges } = setup()
  key('Space')
  expect(edges).toEqual(['+jump'])
  edges.push(...input.sample().pressed)
  input.dispose()
  key('Space',{},'keyup')
  key('Space')
  expect(edges).toEqual(['+jump','jump','-jump'])
})

test('D5 200 seeded timelines match an independent model', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const { input, edges, pad, button } = setup()
    const jump = button('jump'), fire = button('fire')
    let random = seed, keyboard = false, finger = false, trigger = false
    let physical = false, active = false, blurred = false
    const expected: string[] = []
    let held: string[] = [], pressed: string[] = []
    function observe() {
      for (const name of ['jump','fire']) {
        const down = name === 'jump' ? keyboard || finger || active : trigger
        if (down === held.includes(name)) continue
        expected.push((down ? '+' : '-') + name)
        if (down) {
          held.push(name)
          pressed = pressed.filter(a => a !== name).concat(name)
        } else held = held.filter(a => a !== name)
      }
    }
    for (let n = 0; n < 300; n++) {
      random = (Math.imul(1664525,random) + 1013904223) >>> 0
      const op = random >>> 28
      if (op < 3 || n === 299) {
        expect(input.sample(),`seed ${seed} step ${n}`).toEqual({held,pressed})
        pressed = []
      } else if (op === 3) {
        window.dispatchEvent(new Event('blur'))
        blurred = true
        keyboard = finger = active = trigger = false
        pressed = []
      } else if (op === 4) {
        window.dispatchEvent(new Event('focus'))
        blurred = false
      } else if (op < 8) {
        key('Space')
        keyboard = false
        observe()
        keyboard = true
      } else if (op === 8) {
        key('Space',{},'keyup')
        keyboard = false
      } else if (op < 11) {
        physical = !physical
        pad(physical)
        active = physical && !blurred
      } else if (op < 14) {
        jump.send(finger ? 'pointerup' : 'pointerdown',7)
        finger = !finger
      } else {
        fire.send(trigger ? 'pointercancel' : 'pointerdown',8)
        trigger = !trigger
      }
      observe()
    }
    for (const name of ['fire','jump']) {
      const forAction = (edge: string) => edge.slice(1) === name
      expect(edges.filter(forAction),`seed ${seed}`).toEqual(expected.filter(forAction))
    }
    input.dispose()
  }
})

test('sampling inside a pad callback neither drops nor sticks the rest of the batch', () => {
  const { pads } = browser()
  const input = createInput({ keys:{}, pad:{ south:'jump', east:'fire', west:'dash' },
    change(action,down) { if (action === 'fire' && down) input.sample() } })
  pads.mockReturnValue([device([],0)])
  input.sample()
  pads.mockReturnValue([device([],1,2)])
  expect(input.sample().held).toEqual(['fire','dash'])
  pads.mockReturnValue([device()])
  expect(input.sample().held).toEqual([])
})

test('sampling inside an unplug callback keeps the replacement pad', () => {
  const { pads } = browser()
  const input = createInput({ keys:{}, pad:{ south:'jump', east:'fire' },
    change(_,down) { if (!down) input.sample() } })
  pads.mockReturnValue([device([],0,1)])
  input.sample()
  window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'),{gamepad:{index:0}}))
  expect(input.sample().held).toEqual(['jump','fire'])
})

test('swipe follows one pointer, re-anchors at 24 CSS pixels and cancels',() => {
  browser()
  const turns:string[] = []
  const input = createInput({ keys:{}, pad:{}, gestures:{ swipe:{right:'right',up:'up',down:'down'} },
    change(dir,down) { if (down) turns.push(dir) } })
  const { element } = pointTarget()
  input.area(element)
  function stroke(type:string, pointerId:number, clientX=50, clientY=50) {
    const target = type === 'pointerup' ? window : element
    target.dispatchEvent(Object.assign(new Event(type),{button:0,pointerId,clientX,clientY}))
  }
  stroke('pointerdown',1)
  stroke('pointerdown',2)
  stroke('pointermove',2,100)
  stroke('pointerup',2)
  stroke('pointermove',1,73)
  expect(turns).toEqual([])
  stroke('pointermove',1,74)
  stroke('pointermove',1,74,26)
  stroke('pointerup',1)
  stroke('pointermove',1,50,100)
  expect(turns).toEqual(['right','up'])
  input.dispose()
})

test('per-pad thresholds, delay and interval', () => {
  const { pads,tick } = browser(), change = vi.fn()
  const input = createInput({ keys:{},pad:{right:'move'},repeat:['move'],change,
    settings:{pad:{press:.8,release:.2,delay:80,interval:20}} })
  pads.mockReturnValue([device([.7])])
  tick()
  expect(change).not.toHaveBeenCalled()
  pads.mockReturnValue([device([.9])])
  tick()
  pads.mockReturnValue([device([.25])])
  tick(79)
  tick(80)
  tick(99)
  tick(100)
  pads.mockReturnValue([device([.19])])
  tick(120)
  expect(change.mock.calls).toEqual([['move',true],['move',true],['move',true],['move',false]])
  input.dispose()
})

test('key aliases and shifted bindings release by physical code', () => {
  browser()
  const input = createInput({keys:{ Digit3:'three', '?':'help', 'Shift+ArrowUp':'ten' },pad:{}})
  key('Numpad3')
  key('Slash',{key:'?'})
  key('ArrowUp',{shiftKey:true})
  for (const code of ['Numpad3','Slash','ArrowUp']) key(code,{},'keyup')
  expect(input.sample()).toEqual({held:[],pressed:['three','help','ten']})
  input.dispose()
})

for (const button of [1,9]) test('dialog owns keyboard and pad until release '+button, () => {
  const { pads,tick } = browser()
  let open = false
  vi.stubGlobal('Element',class {})
  Object.assign(document,{ querySelector:() => open ? { close() { open = false } } : null })
  const input = createInput({keys:{Space:'go',Enter:'go'},pad:{south:'go',start:'go',east:'go'},gestures:{tap:'go'}})
  const area = pointTarget()
  input.area(area.element)
  key('Space')
  open = true
  document.dispatchEvent(new Event('focusin'))
  expect(key('Enter')).toBe(false)
  expect(key('Space')).toBe(false)
  area.send('pointerdown',1)
  area.send('pointerup',1)
  pads.mockReturnValue([device([],0)])
  tick()
  expect(open).toBe(true)
  pads.mockReturnValue([device([],0,button)])
  tick()
  expect(open).toBe(false)
  expect(input.sample()).toEqual(empty)
  input.dispose()
})

for (const once of [true,false]) test('swipe distance, same direction and once='+once, () => {
  browser()
  const change = vi.fn(), area = pointTarget()
  const input = createInput({keys:{},pad:{},change,gestures:{swipe:{right:'r',left:'l'},once},settings:{pointer:{swipe:5}}})
  input.area(area.element)
  area.send('pointerdown',4)
  for (const x of [4,5,10,5]) area.send('pointermove',4,x)
  expect(change.mock.calls.filter(c => c[1]).map(c => c[0])).toEqual(once ? ['r'] : ['r','l'])
  input.dispose()
})

test('drag radius, independent jump and return to centre', () => {
  browser()
  const input = createInput({keys:{},pad:{},gestures:{drag:{left:'left',right:'right'},rightHalf:'jump'},settings:{pointer:{radius:15}}})
  const area = pointTarget()
  input.area(area.element)
  area.send('pointerdown',1)
  area.send('pointerdown',2,2)
  area.send('pointermove',1,14)
  expect(input.sample().held).toEqual(['jump'])
  area.send('pointermove',1,-15)
  expect(input.sample().held).toEqual(['jump','left'])
  area.send('pointermove',1,0)
  expect(input.sample().held).toEqual(['jump'])
  area.send('pointercancel',2)
  expect(input.sample().held).toEqual([])
  input.dispose()
})

test('a thumb may slip 15 px and still tap, not 16', () => {
  browser()
  const change = vi.fn(), node = pointTarget()
  const input = createInput({keys:{},pad:{},change,gestures:{tap:'open'}})
  input.area(node.element)
  for (const [id,x,taps] of [[1,15,1],[2,16,1]] as const) {
    node.send('pointerdown',id)
    node.send('pointermove',id,x)
    node.send('pointerup',id,x)
    expect(change.mock.calls.filter(([,down]) => down)).toHaveLength(taps)
  }
  input.dispose()
})

test('tap, hold and moving away and back', () => {
  browser()
  vi.useFakeTimers()
  try {
    const area = pointTarget(), change = vi.fn()
    const input = createInput({keys:{},pad:{},change,gestures:{tap:'open',longPress:'flag'},settings:{pointer:{longPress:75}}})
    input.area(area.element)
    area.send('pointerdown',1,4)
    vi.advanceTimersByTime(74)
    expect(change).not.toHaveBeenCalled()
    area.send('pointerup',1,4)
    expect(change).toHaveBeenCalledWith('open',true,{x:4,y:0})
    area.send('pointerdown',1)
    vi.advanceTimersByTime(75)
    expect(change).toHaveBeenCalledWith('flag',true,{x:0,y:0})
    area.send('pointerup',1)
    area.send('pointerdown',1)
    area.send('pointermove',1,50)
    area.send('pointermove',1)
    vi.advanceTimersByTime(100)
    area.send('pointerup',1)
    expect(change).toHaveBeenCalledTimes(4)
    input.dispose()
  } finally { vi.useRealTimers() }
})

for (const stop of ['pointercancel','lostpointercapture','blur','reset','remove','dispose']) test('gesture ends on '+stop, () => {
  browser()
  vi.useFakeTimers()
  try {
    const area = pointTarget(), change = vi.fn()
    const input = createInput({keys:{},pad:{},change,gestures:{tap:'open',longPress:'flag'}})
    const remove = input.area(area.element)
    area.send('pointerdown',1)
    if (stop === 'remove') remove?.()
    else if (stop === 'dispose' || stop === 'reset') input[stop]()
    else if (stop === 'blur') window.dispatchEvent(new Event(stop))
    else area.send(stop,1)
    vi.advanceTimersByTime(400)
    area.send('pointerup',1)
    expect(change).not.toHaveBeenCalled()
    input.dispose()
  } finally { vi.useRealTimers() }
})

test('a game can handle arrows while its range is focused', () => {
  browser()
  const slider = Object.assign(new HTMLElement(),{matches:(s:string) => s==='input[type=range]'})
  for (const rangeArrows of [false,true]) {
    const input = createInput({keys:{'Shift+ArrowRight':'more'},pad:{},settings:{keyboard:{rangeArrows}}})
    const event = Object.assign(new Event('keydown',{cancelable:true}),{code:'ArrowRight',shiftKey:true})
    Object.defineProperty(event,'target',{value:slider})
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(rangeArrows)
    expect(input.sample().pressed).toEqual(rangeArrows ? ['more'] : [])
    input.dispose()
  }
})

test('nested controls keep the pointer and the area accepts secondary clicks elsewhere', () => {
  browser()
  vi.stubGlobal('Element',HTMLElement)
  const change = vi.fn(), area = pointTarget()
  const input = createInput({keys:{},pad:{},gestures:{secondary:'flag', tap:'open'},change})
  input.area(area.element)
  for (const tag of ['button','a','input','dialog']) {
    const child = Object.assign(new HTMLElement(),{closest:(s:string) => s.split(',').includes(tag)})
    const down = Object.assign(new Event('pointerdown',{cancelable:true}),{pointerId:1,button:0,clientX:0,clientY:0})
    Object.defineProperty(down,'target',{value:child})
    expect(area.element.dispatchEvent(down)).toBe(true)
    area.send('pointerup',1)
  }
  expect(change).not.toHaveBeenCalled()
  area.element.dispatchEvent(Object.assign(new Event('pointerdown'),{pointerId:1,button:2,clientX:2,clientY:7}))
  expect(change.mock.calls).toEqual([['flag',true,{x:2,y:7}],['flag',false]])
  input.dispose()
})

test('a lane stays held when moving across the picture and releases on removal', () => {
  browser()
  const area = pointTarget()
  const input = createInput({keys:{},pad:{},gestures:{press:x => x<0?'left':'right'}})
  const remove = input.area(area.element)
  area.send('pointerdown',1)
  area.send('pointermove',1,2)
  expect(input.sample().held).toEqual(['left'])
  remove?.()
  expect(input.sample()).toEqual(empty)
  input.dispose()
})

test('isometric drag keeps the quadrant until the six pixel margin', () => {
  browser()
  const area = pointTarget()
  const input = createInput({keys:{},pad:{},gestures:{drag:{left:'left',up:'up',right:'right',down:'down'}}})
  input.area(area.element)
  area.send('pointerdown',1)
  for (const [x,action] of [[12,'up'],[-5,'up'],[-6,'left']] as const) {
    area.element.dispatchEvent(Object.assign(new Event('pointermove'),{pointerId:1,clientX:x,clientY:-20}))
    expect(input.sample().held).toEqual([action])
  }
  input.reset()
  area.send('pointermove',1,30)
  expect(input.sample()).toEqual(empty)
  input.dispose()
})
