import { createBridge } from 'aibridgejs'
import { createIframeAdapter } from 'aibridgejs/iframe'
import { decode, encode, read, write } from './save'

export function adapter(peer: Window) {
  return createIframeAdapter(window, {
    targetOrigin: location.origin, postTarget: peer, expectedSource: peer,
  })
}

export function progress() {
  const key = 'sokoban.local'
  const bridge = parent === window ? undefined : createBridge({ adapter: adapter(parent), timeoutMs: 1500 })
  let hostLevel: number | undefined
  let disposed = false
  let timer: ReturnType<typeof setTimeout> | undefined
  return {
    async load(show: (level: number, waiting: boolean) => void) {
      if (!bridge) return show(read(key), false)
      // Let play begin after 1.5 s, keeping the same request open for a late reply.
      timer = setTimeout(() => show(read(key), true), 1500)
      try {
        hostLevel = decode(await bridge.call('load', undefined, { timeoutMs: 10000 }))
      } catch {
        if (!disposed) show(read(key), true)
        return
      } finally {
        clearTimeout(timer)
      }
      if (!disposed) show(hostLevel, false)
    },
    async save(level: number) {
      if (!bridge || hostLevel === undefined) return write(key, level)
      if (level <= hostLevel) return true
      try { return await bridge.call('save', encode(level)) === true }
      catch { return disposed }
    },
    dispose() { disposed = true; clearTimeout(timer); bridge?.dispose() },
  }
}
