/** The games on the site, in display order. The code is in games/<id>/. */
interface Game {
  readonly id: string
  /** For a game that shares its folder with others: games/<folder>/, opened with ?game=<id>. */
  readonly folder?: string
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
  {
    id: 'snake',
    title: { zh: '貪食蛇', en: 'Snake' },
    summary: { zh: '吃果子，穿過太空傳送門。', en: 'Collect fruit and slip through portals in space.' },
  },
  {
    id: 'mines',
    title: { zh: '踩地雷', en: 'No-guess mines' },
    summary: { zh: '每一盤都能靠推理解完，不用猜。', en: 'Every board can be solved by reasoning alone.' },
  },
  {
    id: 'mining',
    title: { zh: '採礦季', en: 'Mining season' },
    summary: { zh: '三十天內蓋礦機、賣礦，賺贏工頭。', en: 'Build rigs and sell ore for thirty days, and beat the foreman.' },
  },
  {
    id: 'dicesmith',
    title: { zh: '先手骰工坊', en: 'Fair dice' },
    summary: { zh: '交換骰子上的數字，讓每顆一樣公平。', en: 'Swap numbers between dice until every one is fair.' },
  },
  {
    id: 'dice',
    title: { zh: '擲骰', en: 'Dice' },
    summary: { zh: '選一邊再擲骰。虛擬點數，不能兌換。', en: 'Pick a side and roll. Virtual points, no cash value.' },
  },
  {
    id: 'kite',
    title: { zh: '放風箏', en: 'Kite' },
    summary: { zh: '趁線還沒斷，把風箏收回來。虛擬點數，不能兌換。', en: 'Bring the kite in before its line snaps. Virtual points, no cash value.' },
  },
  {
    id: 'skip',
    title: { zh: '打水漂', en: 'Stone skipping' },
    summary: { zh: '先選多遠，再把石頭丟出去。虛擬點數，不能兌換。', en: 'Choose a distance, then throw the stone. Virtual points, no cash value.' },
  },
  {
    id: 'tide',
    title: { zh: '潮汐牌', en: 'Tide marks' },
    summary: { zh: '猜下一張潮位更高還是更低。虛擬點數，不能兌換。', en: 'Will the next tide be higher or lower? Virtual points, no cash value.' },
  },
  {
    id: 'weather',
    title: { zh: '天氣轉盤', en: 'Weather wheel' },
    summary: { zh: '選一種天氣，再轉動木輪。虛擬點數，不能兌換。', en: 'Pick a weather and spin the wooden wheel. Virtual points, no cash value.' },
  },
  {
    id: 'fireflies',
    title: { zh: '螢火池', en: 'Firefly pond' },
    summary: { zh: '選幾片荷葉，等螢火蟲停上來。虛擬點數，不能兌換。', en: 'Choose lily pads and wait for the fireflies. Virtual points, no cash value.' },
  },
  {
    id: 'kiln',
    folder: 'slots',
    title: { zh: '柴窯', en: 'Wood Kiln' },
    summary: { zh: '燒滿一窯陶器的老虎機。虛擬點數，不能兌換。', en: 'A slot game about filling a kiln. Virtual points, no cash value.' },
  },
  {
    id: 'orchard',
    folder: 'slots',
    title: { zh: '果園', en: 'Orchard' },
    summary: { zh: '水果消掉再落下的老虎機。虛擬點數，不能兌換。', en: 'A slot game of falling fruit. Virtual points, no cash value.' },
  },
  {
    id: 'fox',
    folder: 'slots',
    title: { zh: '雪狐', en: 'Snow Fox' },
    summary: { zh: '雪狐每轉走一格的老虎機。虛擬點數，不能兌換。', en: 'A slot game with a fox that walks the reels. Virtual points, no cash value.' },
  },
]

/** The address of a game below the site root. */
export const address = ({ id, folder }: Game, lang: 'zh' | 'en') => folder ? `/${folder}/?game=${id}&lang=${lang}` : `/${id}/?lang=${lang}`
/** The list picture: 16:9 WebP. */
export const poster = ({ id, folder }: Game) => folder ? `games/${folder}/poster-${id}.webp` : `games/${id}/poster.webp`
