interface Lab {
  id: string
  ready: boolean
  step(inputs: readonly unknown[]): void
  hash(): string
  state(): unknown
  tape?: readonly unknown[]
  events: readonly unknown[]
  phase: string
}

declare global {
  interface Window { __lab?: Lab }
}

export const testMode = typeof location !== 'undefined' && new URLSearchParams(location.search).get('test') === '1'
