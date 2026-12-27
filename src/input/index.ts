import { machine, type Pad } from './state'
import { keyboard, gamepad } from './devices'
import { pointer, type Gestures } from './pointer'
import { defaults, type Settings, type Point } from './settings'
export type { Frame } from './state'

export function createInput<const A extends string>({ keys, pad, repeat = [], gestures = {}, settings, change }: {
  keys: Record<string, A>
  pad: Pad<A>
  gestures?: Gestures<A>
  settings?: Settings
  repeat?: readonly NoInfer<A>[]
  change?: (action: NoInfer<A>, down: boolean, point?:Point) => void
}) {
  const state = machine<A>(change, repeat)
  const lifetime = new AbortController()
  const { signal } = lifetime
  const dialog = () => document.querySelector?.<HTMLDialogElement>('dialog[open]') ?? null
  const source = { state, signal, dialog }
  keyboard(source, keys)
  const controller = gamepad(source, pad, repeat, { ...defaults.pad, ...settings?.pad })
  const contacts = pointer(source, gestures, { ...defaults.pointer, ...settings?.pointer })
  function reset() {
    controller.reset()
    state.reset()
    contacts.reset()
  }
  window.addEventListener('blur', reset, { signal })
  window.addEventListener('pagehide', reset, { signal })
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset() }, { signal })
  document.addEventListener('focusin', () => { if (dialog()) reset() }, { signal })
  return {
    sample() { controller.poll(); return state.sample() },
    reset, touch:contacts.touch, area:contacts.area,
    dispose() { lifetime.abort(); state.reset() },
  }
}
