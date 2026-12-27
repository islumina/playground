import { machine } from './state'
import { connect, type Bindings } from './devices'
import type { Point } from './settings'
export type { Frame } from './state'

export function createInput<const A extends string>(bindings: Bindings<A> & {
  change?: (action: NoInfer<A>, down: boolean, point?:Point) => void
}) {
  const state = machine<A>(bindings.change, bindings.repeat)
  const lifetime = new AbortController()
  const { signal } = lifetime
  const dialog = () => document.querySelector?.<HTMLDialogElement>('dialog[open]') ?? null
  const devices = connect<A>({ state, signal, dialog },bindings)
  function reset() {
    devices.reset()
    state.reset()
  }
  window.addEventListener('blur', reset, { signal })
  window.addEventListener('pagehide', reset, { signal })
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset() }, { signal })
  document.addEventListener('focusin', () => { if (dialog()) reset() }, { signal })
  return {
    sample() { devices.poll(); return state.sample() },
    reset, touch:devices.touch, area:devices.area,
    dispose() { lifetime.abort(); state.reset() },
  }
}
