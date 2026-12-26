/** The games on the site, in display order. The code and poster.webp are in games/<id>/. */
interface Game {
  readonly id: string
  readonly title: { readonly zh: string, readonly en: string }
  readonly summary: { readonly zh: string, readonly en: string }
}

export const games: readonly Game[] = [
  {
    id: 'racer',
    title: { zh: '賽車', en: 'Cinder Coast' },
    summary: { zh: '跑完三段海岸公路，擠進指定名次。', en: 'Race three coastal stages and finish in the places.' },
  },
  {
    id: 'heist',
    title: { zh: '潛行', en: 'Lamplight' },
    summary: { zh: '避開巡邏，收齊三封信再走到綠門。', en: 'Slip past the patrols, collect three letters and reach the green gate.' },
  },
  {
    id: 'tower',
    title: { zh: '塔防', en: 'Briar Watch' },
    summary: { zh: '在路旁蓋塔，守住旗子。', en: 'Build towers along the road and guard the flag.' },
  },
  {
    id: 'factory',
    title: { zh: '工坊', en: 'Tidemill' },
    summary: { zh: '把原料加工後送到紅旗。', en: 'Turn raw materials into goods and carry them to the red flag.' },
  },
  {
    id: 'platformer',
    title: { zh: '平台', en: 'Sky Post' },
    summary: { zh: '跑跳過四關，抵達金色大門。', en: 'Run and jump through four routes to the gold gate.' },
  },
  {
    id: 'rhythm',
    title: { zh: '節奏', en: 'Sunset Press' },
    summary: { zh: '跟著拍子按下音符。', en: 'Hit the notes on the beat.' },
  },
  {
    id: 'sokoban',
    title: { zh: '倉庫番', en: 'Sokoban' },
    summary: { zh: '把木箱推到綠色標記上。', en: 'Push every crate onto a green target.' },
  },
]
