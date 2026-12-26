// Escape ordinary keys starting with $ so a data object cannot impersonate a tag.
export function canonical(value: unknown, plain = false): string {
  const seen = new Set<object>()
  function encode(v: unknown): string {
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return JSON.stringify(v)
    if (typeof v === 'number') {
      if (Object.is(v, -0)) return plain ? '0' : '{"$number":"-0"}'
      if (Number.isFinite(v)) return String(v)
      if (!plain) return JSON.stringify({ $number: String(v) })
    }
    if (typeof v !== 'object' || seen.has(v)) throw new TypeError('Invalid or cyclic data')
    seen.add(v)
    try {
      if (!plain) {
        if (v instanceof Map || v instanceof Set) {
          const tag = v instanceof Map ? '$map' : '$set'
          return '{"' + tag + '":[' + Array.from(v, encode).sort().join(',') + ']}'
        }
        if (ArrayBuffer.isView(v) && !(v instanceof DataView)) {
          const values = Object.values(v).map((n: unknown) => typeof n === 'bigint' ? String(n) : n)
          return '{"$typed":' + encode([v.constructor.name, values]) + '}'
        }
      }
      if (Object.getOwnPropertySymbols(v).length) throw new TypeError('Symbol keys')
      const keys = Object.keys(v)
      if (Array.isArray(v)) {
        if (keys.length !== v.length || keys.some((k, i) => k !== String(i))) throw new TypeError('Sparse or extended array')
        return '[' + v.map(encode).join(',') + ']'
      }
      const proto = Object.getPrototypeOf(v)
      if (proto !== Object.prototype && proto !== null) throw new TypeError('Expected plain data')
      return '{' + keys.sort().map(k => {
        const key = !plain && k.startsWith('$') ? '$' + k : k
        return JSON.stringify(key) + ':' + encode(Reflect.get(v, k))
      }).join(',') + '}'
    } finally {
      seen.delete(v)
    }
  }
  return encode(value)
}

export function hash(value: unknown): string {
  let h = 0x811c9dc5
  for (const byte of new TextEncoder().encode(canonical(value))) h = Math.imul(h ^ byte, 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
}
