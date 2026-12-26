import { adapter } from './bridge'
import { decode, encode, read, write } from './save'

const frame = document.querySelector('iframe')!
const key = 'sokoban.host'
function connect() {
  const peer = adapter(frame.contentWindow!)
  peer.subscribe(message => {
    if (message.kind !== 'request' || typeof message.id !== 'string' || message.id.length > 128) return
    let payload: string | boolean
    if (message.method === 'load') payload = encode(read(key))
    else if (message.method === 'save') {
      const level = decode(message.payload)
      payload = level > 0 && write(key, level)
    } else return
    void peer.post({ kind: 'response', id: message.id, ok: true, timestamp: Date.now(), payload })
  })
  window.addEventListener('pagehide', () => peer.dispose(), { once: true })
}
connect()
window.addEventListener('pageshow', event => { if (event.persisted) connect() })
frame.src = './index.html' + location.search
