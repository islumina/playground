import { mount, unmount, type Component } from 'svelte'
import { zh } from './locale'

export function mountPage(App: Component) {
  let page: ReturnType<typeof mount> | undefined
  if (zh) document.documentElement.lang = 'zh-Hant-TW'
  function show() {
    page ??= mount(App, { target: document.body })
  }
  window.addEventListener('pagehide', () => {
    if (page) void unmount(page)
    page = undefined
  })
  window.addEventListener('pageshow', show)
  show()
}
