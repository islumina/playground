import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js'
import { ease, type Clock } from './clock.ts'
import type { Layers, Sway, Theme } from './theme.ts'

interface Token {
  view: Container
  shadow: Graphics
  glow: Sprite | null
  picture: Sprite
  label: Text | null
  symbol: number
  column: number
  /** Whole numbers are at rest; reels pass through the values between. */
  row: number
  lift: number
  size: number
  dim: number
  fade: number
  turn: number
}

/** The symbols on the grid. Knows where things stand and how they move, nothing about pays. */
export function createBoard(options: {
  theme: Theme, textures: readonly Texture[], layers: Layers, clock: Clock, columns: number, rows: number, glow: Texture
}) {
  const { theme, textures, layers, clock, columns, rows, glow } = options
  layers.tokens.sortableChildren = true
  let sway: Sway = { x: 0, y: 0 }
  const grid: (Token | null)[] = Array(columns * rows).fill(null)
  const loose = new Set<Token>()
  const free: Token[] = []

  function put(token: Token) {
    const place = theme.place(token.column, token.row, token.lift, sway)
    token.view.position.set(place.x, place.y)
    token.view.scale.set(place.scale * token.size)
    token.view.alpha = place.alpha * token.fade
    token.view.zIndex = place.scale * 1000 + token.column
    token.picture.rotation = token.turn
    // The shadow stays on the ground when its thing is in the air.
    const ground = token.lift ? theme.place(token.column, token.row, 0, sway) : place
    token.shadow.position.set((ground.x - place.x) / place.scale, (ground.y - place.y) / place.scale)
    token.shadow.alpha = theme.token.shadow * Math.max(0, 1 - token.lift / 500)
    const shade = Math.round(255 * token.dim)
    token.picture.tint = shade << 16 | shade << 8 | shade
  }

  function dress(token: Token, symbol: number) {
    token.symbol = symbol
    const texture = textures[symbol]!
    token.picture.texture = texture
    token.picture.scale.set(theme.token.size * (theme.token.scale?.[token.symbol] ?? 1) / Math.max(texture.width, texture.height))
  }

  function take(symbol: number, column: number, row: number): Token {
    let token = free.pop()
    if (!token) {
      const view = new Container()
      const shadow = new Graphics().ellipse(0, 0, theme.token.size * .36, theme.token.size * .1).fill({ color: 0x000000, alpha: 1 })
      const picture = new Sprite()
      picture.anchor.set(.5, theme.token.anchorY)
      view.addChild(shadow, picture)
      token = { view, shadow, glow: null, picture, label: null, symbol, column, row, lift: 0, size: 1, dim: 1, fade: 1, turn: 0 }
    }
    Object.assign(token, { column, row, lift: 0, size: 1, dim: 1, fade: 1, turn: 0 })
    dress(token, symbol)
    layers.tokens.addChild(token.view)
    loose.add(token)
    put(token)
    return token
  }

  function drop(token: Token) {
    token.glow?.destroy()
    token.glow = null
    token.label?.destroy()
    token.label = null
    token.view.removeFromParent()
    loose.delete(token)
    free.push(token)
  }

  const at = (cell: number) => grid[cell] ?? null
  function clear(cell: number) {
    const token = grid[cell]
    if (token) drop(token)
    grid[cell] = null
  }

  const board = {
    update(next: Sway) {
      sway = next
      for (const token of loose) put(token)
    },
    set(symbols: readonly number[]) {
      for (let cell = 0; cell < symbols.length; cell++) {
        clear(cell)
        grid[cell] = take(symbols[cell]!, Math.floor(cell / rows), cell % rows)
      }
    },
    /** Turns one reel to its stop. The strip runs past in its true order; only the start is patched to what was showing. */
    async reel(column: number, strip: readonly number[], stop: number, turns: number, length: number) {
      const old = Array.from({ length: rows }, (_, row) => at(column * rows + row)?.symbol ?? strip[(stop + turns + row) % strip.length]!)
      for (let row = 0; row < rows; row++) clear(column * rows + row)
      const symbolAt = (index: number) => index >= turns && index < turns + rows ? old[index - turns]! : strip[(stop + index) % strip.length]!
      const tokens = Array.from({ length: rows + 2 }, (_, i) => take(symbolAt(turns + Math.min(i, rows - 1)), column, i - 1))
      await clock.tween(length, t => {
        const top = turns * (1 - t)
        const whole = Math.floor(top)
        tokens.forEach((token, i) => {
          token.row = i - (top - whole)
          const index = whole + i
          const symbol = index < 0 ? strip[(stop + index + strip.length) % strip.length]! : symbolAt(index)
          if (symbol !== token.symbol) dress(token, symbol)
        })
      }, ease.settle)
      tokens.forEach((token, i) => {
        if (i >= rows) { drop(token); return }
        token.row = i
        dress(token, strip[(stop + i) % strip.length]!)
        grid[column * rows + i] = token
      })
    },
    /** Lets the given symbols fall into empty cells of a column, the lowest first. */
    async fall(column: number, symbols: readonly (readonly [row: number, symbol: number])[], delay: number, landed: () => void) {
      await Promise.all([...symbols].sort((a, b) => b[0] - a[0]).map(async ([row, symbol], i) => {
        const token = take(symbol, column, row)
        grid[column * rows + row] = token
        token.lift = 900
        token.fade = 0
        token.turn = ((column * 7 + row * 5 + symbol) % 9 - 4) * .12
        await clock.tween(420, t => { token.lift = 900 * (1 - t); token.fade = 1 }, ease.bounce, delay + i * 55)
        token.lift = 0
        landed()
      }))
    },
    /** Moves the symbols left in a column down to their new rows. */
    slide(moves: readonly (readonly [from: number, to: number])[]) {
      const moving = moves.map(([from, to]) => ({ token: grid[from]!, from, to }))
      for (const { from } of moving) grid[from] = null
      for (const { token, to } of moving) grid[to] = token
      return Promise.all(moving.map(({ token, from, to }) => clock.tween(260, t => {
        token.row = from % rows + (to % rows - from % rows) * t
      }, ease.both)))
    },
    async leave(cells: readonly number[], each?: (x: number, y: number) => void) {
      await Promise.all(cells.map(async (cell, i) => {
        const token = grid[cell]
        if (!token) return
        await clock.wait(i * 18)
        each?.(token.view.x, token.view.y - theme.token.size * .3)
        await clock.tween(220, t => { token.size = 1 + .25 * t; token.fade = 1 - t; token.lift = 60 * t }, ease.in)
        clear(cell)
      }))
    },
    /** Shows which cells paid. The rest step back into the shade. */
    async pulse(cells: ReadonlySet<number>, length: number) {
      grid.forEach((token, cell) => { if (token && !cells.has(cell)) token.dim = .45 })
      await clock.tween(length, t => {
        for (const cell of cells) { const token = grid[cell]; if (token) token.size = 1 + .13 * Math.sin(Math.min(1, t * 1.6) * Math.PI) }
      })
      for (const cell of cells) { const token = grid[cell]; if (token) token.size = 1 }
    },
    bright() { for (const token of grid) if (token) token.dim = 1 },
    fade(cells: readonly number[], length: number) {
      const tokens = cells.map(cell => grid[cell]).filter(token => !!token)
      for (const cell of cells) grid[cell] = null
      return clock.tween(length, t => { for (const token of tokens) { token.dim = 1 - .6 * t; token.fade = 1 - t } })
        .then(() => tokens.forEach(drop))
    },
    /** A lit thing with its value written on it. */
    light(cell: number, symbol: number, text: string) {
      let token = grid[cell]
      if (!token) token = grid[cell] = take(symbol, Math.floor(cell / rows), cell % rows)
      if (!token.glow) {
        token.glow = new Sprite(glow)
        token.glow.anchor.set(.5)
        token.glow.blendMode = 'add'
        token.glow.scale.set(theme.token.size * 1.7 / glow.width)
        token.glow.position.set(0, -theme.token.size * .42)
        token.view.addChildAt(token.glow, 0)
      }
      if (!token.label) {
        token.label = new Text({ text, style: {
          fontFamily: 'Iowan Old Style, Palatino, Noto Serif TC, serif', fontSize: 46, fontWeight: '700',
          fill: 0xfff4dc, stroke: { color: 0x3a1206, width: 8, join: 'round' },
        } })
        token.label.anchor.set(.5)
        token.label.position.set(0, -theme.token.size * .36)
        token.view.addChild(token.label)
      }
      return token
    },
    relabel(cell: number, text: string) {
      const label = grid[cell]?.label
      if (label) label.text = text
    },
    /** A small hop, used when something lands or is counted. */
    hop(cell: number, height = 26) {
      const token = grid[cell]
      if (!token) return Promise.resolve()
      return clock.tween(240, t => { token.lift = height * Math.sin(t * Math.PI) }).then(() => { token.lift = 0 })
    },
    token: at,
    position: (cell: number) => theme.place(Math.floor(cell / rows), cell % rows, 0, sway),
    clear() { for (let cell = 0; cell < grid.length; cell++) clear(cell); for (const token of [...loose]) drop(token) },
    dispose() {
      board.clear()
      for (const token of free) token.view.destroy({ children: true })
      free.length = 0
    },
  }
  return board
}
export type Board = ReturnType<typeof createBoard>
