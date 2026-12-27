import { defaults, type Point } from './settings'
export type Frame<A extends string> = { held: A[], pressed: A[] }
export function machine<A extends string>(change?: (action: A, down: boolean, point?: Point) => void, repeat: readonly A[] = []) {
  const sources = new Map<string, A>()
  const held = new Set<A>(), pressed = new Set<A>()
  let generation = 0
  function set(id: string, action?: A, repeating?: boolean, point?: Point) {
    const old = sources.get(id)
    if (repeating) {
      if (old !== undefined && old === action && repeat.includes(old)) change?.(old, true)
      return
    }
    // Only a fresh keyboard down can imply a missed release.
    if (old === action && repeating !== false) return
    const start = generation
    if (old !== undefined) {
      sources.delete(id)
      if (![...sources.values()].includes(old)) {
        held.delete(old)
        change?.(old, false)
        if (generation !== start) return
      }
    }
    if (action !== undefined) {
      sources.set(id, action)
      if (held.has(action)) return
      held.add(action)
      // Event-driven games may never sample. Keep only the latest press per action.
      pressed.delete(action)
      pressed.add(action)
      if (point) change?.(action, true, point)
      else change?.(action, true)
    }
  }
  function release(prefix = '') {
    for (const id of sources.keys()) if (id.startsWith(prefix)) set(id)
  }
  return {
    set, release, current: (id: string) => sources.get(id),
    reset() { generation++; release(); pressed.clear() },
    sample(): Frame<A> {
      const frame = { held: [...held], pressed: [...pressed] }
      pressed.clear()
      return frame
    },
  }
}

const buttons = ['south','east','west','north','lb','rb','lt','rt','select','start','l3','r3','up','down','left','right'] as const
const stick = ['left','right','up','down'] as const
export type Pad<A> = Partial<Record<typeof buttons[number], A>>
type Device = { mapping: string, connected?: boolean, buttons: readonly { pressed: boolean }[], axes: readonly number[] }

export function decoder<A extends string>(pad: Pad<A>, set: (id: string, action?: A) => void, settings = defaults.pad) {
  let previous = new Map<string, A>()
  function decode(devices: readonly (Device | null)[], reset = false) {
    const next = new Map<string, A>()
    devices.forEach((device, index) => {
      if (device?.mapping !== 'standard' || device.connected === false) return
      const prefix = 'pad' + index + '/'
      buttons.forEach((name, i) => {
        const action = pad[name]
        if (action !== undefined && device.buttons[i]?.pressed) next.set(prefix + name, action)
      })
      stick.forEach((name, i) => {
        const action = pad[name], id = prefix + 'stick/' + name
        const value = (device.axes[i >> 1] ?? 0) * (i % 2 ? 1 : -1)
        if (action !== undefined && (value > settings.press || previous.has(id) && value >= settings.release)) next.set(id, action)
      })
    })
    const old = previous
    previous = next
    // A reset still records physical buttons, so only a fresh edge can reactivate them.
    if (!reset) for (const [id, action] of next) {
      if (previous !== next) return
      if (!old.has(id)) set(id, action)
    }
    for (const id of old.keys()) if (!next.has(id)) set(id)
  }
  decode.forget = (index?: number) => {
    if (index === undefined) previous = new Map()
    else for (const id of previous.keys()) if (id.startsWith('pad' + index + '/')) previous.delete(id)
  }
  return decode
}
