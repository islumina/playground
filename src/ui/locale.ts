// ?lang=zh or ?lang=en wins, then the browser's language.
export const zh = typeof location !== 'undefined' &&
  (new URLSearchParams(location.search).get('lang') ?? navigator.language).startsWith('zh')
export const t = (en: string, chinese: string) => zh ? chinese : en
export const home = zh ? '/' : '/en/'
export const pickName = (en: string, index: number, chinese: readonly string[]) => t(en, chinese[index] ?? en)
