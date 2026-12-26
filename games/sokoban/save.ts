import { levels } from './levels'

export function decode(raw: unknown): number {
  if (typeof raw !== 'string' || raw.length > 128) return 0
  try {
    const data: unknown = JSON.parse(raw)
    if (data && typeof data === 'object' && 'version' in data && data.version === 1 &&
      'level' in data && typeof data.level === 'number' && Number.isInteger(data.level) &&
      data.level >= 0 && data.level <= levels.length) return data.level
  } catch { return 0 }
  return 0
}

export function encode(level: number) {
  return JSON.stringify({ version: 1, level })
}

export function read(key: string) {
  try { return decode(localStorage.getItem(key)) } catch { return 0 }
}

export function write(key: string, level: number) {
  try {
    localStorage.setItem(key, encode(Math.max(read(key), level)))
    return true
  } catch { return false }
}
