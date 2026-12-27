import { decoder, type Pad, type machine } from './state'
import { defaults, type Settings } from './settings'
import { pointer, type Gestures } from './pointer'

export type Bindings<A extends string> = {
  keys: Record<string,A>
  pad: Pad<A>
  gestures?: Gestures<A>
  settings?: Settings
  repeat?: readonly NoInfer<A>[]
}

export type Source<A extends string> = {
  state: Pick<ReturnType<typeof machine<A>>, 'set' | 'current' | 'release'>
  signal: AbortSignal
  dialog: () => HTMLDialogElement | null
}

function keyboard<A extends string>({state, signal, dialog}: Source<A>, keys: Record<string,A>, settings: typeof defaults.keyboard) {
  for (const code of Object.keys(keys)) {
    if (/^(Control|Alt|Meta)(Left|Right)$/.test(code)) throw TypeError('Unusable key: ' + code)
  }
  // A later keystroke can make a mouse-focused button match :focus-visible.
  const visible = 'button:focus-visible,a:focus-visible'
  let focused = document.activeElement?.matches(visible) ? document.activeElement : null
  document.addEventListener('focusin', e => {
    focused = e.target instanceof Element && e.target.matches(visible) ? e.target : null
  }, { signal })
  document.addEventListener('focusout', () => { focused = null }, { signal })

  function key(e: KeyboardEvent) {
    const up = e.type === 'keyup'
    const code = e.code || (/^[a-z]$/i.test(e.key) ? 'Key' + e.key.toUpperCase() : e.key)
    if (!code) return
    const id = 'key/' + code
    if (up && (code === 'MetaLeft' || code === 'MetaRight')) state.release('key/')
    if (up) {
      if (state.current(id) !== undefined) e.preventDefault()
      state.set(id)
      return
    }
    if (dialog()) return
    const binding = e.key === '?' && keys['?'] ? '?' : e.shiftKey && Object.hasOwn(keys,'Shift+'+code)
      ? 'Shift+'+code : code.replace(/^Numpad(?=\d$)/,'Digit')
    const action = Object.hasOwn(keys,binding) ? keys[binding] : undefined
    if (action === undefined || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return
    const el = e.target
    if (el instanceof HTMLElement) {
      if (el.isContentEditable || el.matches('textarea,select,input:not([type=range])')) return
      if (!settings.rangeArrows && el.matches('input[type=range]') && code.startsWith('Arrow')) return
      if (['Space','Enter','NumpadEnter'].includes(code) && el === focused) {
        // Native activation is a single click, even across a round boundary.
        if (e.repeat) e.preventDefault()
        return
      }
    }
    e.preventDefault()
    state.set(id, action, !!e.repeat)
  }
  window.addEventListener('keydown', key, { signal })
  window.addEventListener('keyup', key, { signal })
}

function gamepad<A extends string>({state, signal, dialog}: Source<A>, pad: Pad<A>, repeat: readonly A[], settings: typeof defaults.pad) {
  let previous = new Set<number>()
  let repeating: string | undefined, due = 0
  const decode = decoder<A>(pad, (id,action) => {
    if (action && repeat.includes(action)) {
      repeating = id
      due = performance.now() + settings.delay
    }
    state.set(id,action)
  }, settings)
  let blurred = false, decoding = false
  let frame: number | undefined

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
      const modal = dialog()
      const closing = new Set<number>()
      pads.forEach((pad, i) => {
        if (pad?.mapping !== 'standard' || pad.connected === false) return
        for (const button of [1,9]) if (pad.buttons[button]?.pressed) closing.add(i*16+button)
      })
      const close = modal && !paused && [...closing].some(id => !previous.has(id))
      previous = closing
      decode(pads, paused || !!modal)
      if (close) modal.close()
      if (paused || modal) return
      if (repeating && state.current(repeating) && performance.now() >= due) {
        due = performance.now() + settings.interval
        state.set(repeating,state.current(repeating),true)
      }
    })
  }
  // A callback may sample. Polling again would replace the batch it is part of.
  function batch(run: () => void) {
    const outer = decoding
    decoding = true
    try { run() } finally { decoding = outer }
  }
  const scan = () => poll()
  window.addEventListener('blur', () => { blurred = true }, { signal })
  window.addEventListener('focus', () => { blurred = false }, { signal })
  window.addEventListener('gamepadconnected', scan, { signal })
  window.addEventListener('gamepaddisconnected', e => {
    if (e.gamepad) {
      decode.forget(e.gamepad.index)
      batch(() => state.release('pad' + e.gamepad.index + '/'))
    }
    poll()
  }, { signal })
  signal.addEventListener('abort', () => {
    decode.forget()
    if (frame !== undefined) cancelAnimationFrame(frame)
  })
  poll(false,true)
  return { poll:scan, reset() { repeating = undefined; poll(true) } }
}

// Device wiring lives here. Every source writes through the same sink and
// removes its listeners and pending work when the shared signal aborts.
export function connect<A extends string>(source:Source<A>, {keys,pad,repeat = [],gestures = {},settings}:Bindings<A>) {
  keyboard(source,keys,{ ...defaults.keyboard, ...settings?.keyboard })
  const controller = gamepad(source,pad,repeat,{ ...defaults.pad, ...settings?.pad })
  const contacts = pointer(source,gestures,{ ...defaults.pointer, ...settings?.pointer })
  return {
    touch:contacts.touch, area:contacts.area, poll:controller.poll,
    reset() { controller.reset(); contacts.reset() },
  }
}
