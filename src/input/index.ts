import { decoder, machine, type Pad } from './state'
export type { Frame } from './state'

export function createInput<const A extends string>({ keys, pad, repeat, change }: {
  keys: Record<string, A>
  pad: Pad<A>
  repeat?: readonly NoInfer<A>[]
  change?: (action: NoInfer<A>, down: boolean) => void
}) {
  for (const code of Object.keys(keys)) {
    if (/^(Control|Alt|Meta)(Left|Right)$/.test(code)) throw TypeError('Unusable key: ' + code)
  }
  const state = machine<A>(change, repeat)
  const decode = decoder<A>(pad, state.set)
  const lifetime = new AbortController()
  const { signal } = lifetime
  const attachments = new Set<() => void>()
  const pointers = new Map<number, HTMLElement>()
  const slides = new Map<HTMLElement, A>()
  let blurred = false, decoding = false
  let frame: number | undefined

  // A later keystroke can make a mouse-focused button match :focus-visible.
  const visible = 'button:focus-visible,a:focus-visible'
  let focused = document.activeElement?.matches(visible) ? document.activeElement : null
  document.addEventListener('focusin', e => {
    focused = e.target instanceof Element && e.target.matches(visible) ? e.target : null
  }, { signal })
  document.addEventListener('focusout', () => { focused = null }, { signal })

  function key(e: KeyboardEvent) {
    const up = e.type === 'keyup', id = 'key/' + e.code
    if (up && (e.code === 'MetaLeft' || e.code === 'MetaRight')) state.release('key/')
    const action = Object.hasOwn(keys, e.code) ? keys[e.code] : undefined
    if (action === undefined) return
    if (up) {
      if (state.current(id) !== undefined) e.preventDefault()
      state.set(id)
      return
    }
    if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return
    const el = e.target
    if (el instanceof HTMLElement) {
      if (el.isContentEditable || el.matches('textarea,select,input:not([type=range])')) return
      if (el.matches('input[type=range]') && e.code.startsWith('Arrow')) return
      if (['Space','Enter','NumpadEnter'].includes(e.code) && el === focused) return
    }
    e.preventDefault()
    state.set(id, action, !!e.repeat)
  }
  function devices() {
    try { return navigator.getGamepads?.() ?? [] } catch { return [] }
  }
  function poll(reset = false, initial = false) {
    if (signal.aborted || decoding && !reset) return
    const pads = devices()
    if (pads.some(p => p && p.connected !== false)) {
      frame ??= requestAnimationFrame(() => { frame = undefined; poll() })
    } else if (frame !== undefined) {
      cancelAnimationFrame(frame)
      frame = undefined
    }
    if (!initial) batch(() => {
      const paused = reset || blurred || document.hidden
      decode(pads, paused)
      if (!paused) state.repeatPad()
    })
  }
  // A callback may sample. Polling again would replace the batch it is part of.
  function batch(run: () => void) {
    const outer = decoding
    decoding = true
    try { run() } finally { decoding = outer }
  }
  function reset() {
    pointers.clear()
    poll(true)
    state.reset()
  }
  const scan = () => poll()
  window.addEventListener('keydown', key, { signal })
  window.addEventListener('keyup', key, { signal })
  window.addEventListener('blur', () => { blurred = true; reset() }, { signal })
  window.addEventListener('focus', () => { blurred = false }, { signal })
  window.addEventListener('pagehide', reset, { signal })
  window.addEventListener('gamepadconnected', scan, { signal })
  window.addEventListener('gamepaddisconnected', e => {
    if (e.gamepad) {
      decode.forget(e.gamepad.index)
      batch(() => state.release('pad' + e.gamepad.index + '/'))
    }
    poll()
  }, { signal })
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset() }, { signal })
  poll(false, true)

  function end(id: number) {
    if (pointers.delete(id)) state.set('pointer/' + id)
  }
  for (const name of ['pointerup','pointercancel','lostpointercapture'] as const)
    window.addEventListener(name, e => end(e.pointerId), { signal, capture:true })

  function touch(pick: A | ((x: number, y: number, current: A | undefined) => A | undefined), { follow = false } = {}) {
    return (node: HTMLElement) => {
      if (signal.aborted) return
      const local = new AbortController(), options = { signal: local.signal }
      const original = node.style.touchAction
      node.style.touchAction = 'none'
      if (follow && typeof pick === 'string') slides.set(node, pick)
      function point(e: PointerEvent) {
        const id = e.pointerId
        if (e.type === 'pointerdown') {
          if (e.button !== 0) return
          node.setPointerCapture(id)
          pointers.set(id, node)
        } else if (pointers.get(id) !== node) return
        const source = 'pointer/' + id
        if (typeof pick === 'string') {
          if (e.type === 'pointerdown') return state.set(source, pick)
          for (const [target, action] of slides) {
            const { left, top, width, height } = target.getBoundingClientRect()
            if (e.clientX >= left && e.clientX < left+width && e.clientY >= top && e.clientY < top+height)
              return state.set(source, action)
          }
          return
        }
        const r = node.getBoundingClientRect()
        const norm = (v: number) => Math.max(-1, Math.min(1, 2*v-1))
        const current = e.type === 'pointerdown' ? undefined : state.current(source)
        state.set(source, pick(norm((e.clientX-r.left)/r.width), norm((e.clientY-r.top)/r.height), current))
      }
      node.addEventListener('pointerdown', point, options)
      if (follow) node.addEventListener('pointermove', point, options)
      node.addEventListener('contextmenu', e => e.preventDefault(), options)
      function cleanup() {
        if (!attachments.delete(cleanup)) return
        slides.delete(node)
        local.abort()
        for (const [id, owner] of pointers) if (owner === node) end(id)
        node.style.touchAction = original
      }
      attachments.add(cleanup)
      return cleanup
    }
  }
  return {
    sample() { poll(); return state.sample() }, reset, touch,
    dispose() {
      lifetime.abort()
      decode.forget()
      if (frame !== undefined) cancelAnimationFrame(frame)
      for (const cleanup of attachments) cleanup()
      state.reset()
    },
  }
}
