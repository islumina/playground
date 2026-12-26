<script lang="ts" module>
  import type { Application } from 'pixi.js'
  import type { Cue, State } from './table'

  export interface View<Bet, Round> {
    layout(width: number, height: number): void
    /** The bet that is laid out for the next round. */
    choose?(bet: Bet): void
    /** Called after every change of the table. */
    show(state: State<Round>, cue: Cue | null): void
    /** Moves the picture on. Returns true when nothing moves any more, which lands a running round. */
    advance(ms: number): boolean
    /** Jumps to the end of a running animation. */
    finish(): void
    draw(): void
    dispose(): void
  }
  export type MakeView<Bet, Round, Name> = (app: Application, play: (name: Name) => void) => Promise<View<Bet, Round>>
</script>

<script lang="ts" generics="Bet, Round, Move extends { type: string }, Name extends string">
  import { createLoop } from 'aiecsjs/loop'
  import type { Snippet } from 'svelte'
  import { hash } from '../core/hash'
  import { testMode } from '../core/lab'
  import { createInput } from '../input'
  import { createSound, createStage } from '../platform/public'
  import type { Clip } from '../platform/types'
  import Back from '../ui/Back.svelte'
  import Icon from '../ui/Icon.svelte'
  import { t } from '../ui/locale'
  import { still } from '../ui/still'
  import { createTable, stakes, unit, type Input, type Rules } from './table'

  type Table = State<Round>
  let { title, ground, rules, bet, turns = false, tick, createView, clips, sound: heard, go, mark, aim, over, panel, help: words }: {
    title: string
    /** Colour behind the picture. */
    ground: number
    rules: Rules<Bet, Round, Move>
    bet: Bet
    /** The round waits for the player between moves. Otherwise it lands by itself when the picture stops. */
    turns?: boolean
    /** Sent sixty times a second while a round runs. */
    tick?: Move
    createView: MakeView<Bet, Round, Name>
    clips: Record<Name, Clip>
    sound?: (cue: Cue, table: Table) => Name | null
    /** The main button: its move during a round, and whether a new round has to wait for a bet. */
    go: (table: Table | undefined) => { label: string, move?: Move | null, off?: boolean }
    /** The short result for the row of past rounds. */
    mark: (round: Round) => string
    /** Left, right and the swap button. Up and down too while a round runs, since the stake is fixed then. */
    aim?: (action: 'left' | 'right' | 'up' | 'down' | 'swap', send: (move: Move) => void, table: Table) => void
    over?: Snippet<[Table]>
    panel?: Snippet<[Table | undefined, (move: Move) => void]>
    help: Snippet
  } = $props()

  const asked = new URLSearchParams(location.search).get('seed')
  const seed = asked !== null && /^\d{1,10}$/.test(asked) ? Number(asked) >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0]!
  const format = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2 })
  const points = (n: number) => format.format(n / unit)

  let table = $state.raw<Table>()
  let level = $state(2)
  let history = $state.raw<{ round: number, text: string, won: boolean }[]>([])
  let muted = $state(false)
  let warning = $state('')
  let area: HTMLElement
  let help: HTMLDialogElement
  const phase = $derived(table?.phase ?? 'loading')
  const playing = $derived(phase === 'playing')
  const main = $derived(go(table))

  /** Until then the main button does nothing: a press meant for the round that just ended must not pay for a new one. */
  let quiet = 0

  let dispatch: (input: Input<Bet, Move>) => void = () => {}
  let mute = () => {}
  let choose: (bet: Bet) => void = () => {}
  const send = (move: Move) => dispatch(move)
  function covered() {
    while (level > 0 && table && stakes[level]! * unit > table.balance) level--
  }
  function wager(by: number) {
    if (playing) return
    level = Math.min(stakes.length - 1, Math.max(0, level + by))
    covered()
  }
  function act() {
    if (performance.now() < quiet) return
    if (phase === 'broke') return dispatch({ type: 'refill' })
    if (playing) {
      if (main.move) dispatch(main.move)
      return
    }
    covered()
    dispatch({ type: 'play', stake: stakes[level]!, bet: $state.snapshot(bet) as Bet })
  }

  $effect(() => choose($state.snapshot(bet) as Bet))

  function initialise(canvas: HTMLCanvasElement) {
    const stage = createStage(canvas, { width: 320, height: 320, background: ground })
    const sim = createTable(rules, seed)
    const sound = createSound<Name>({ storageKey: rules.id + '.muted', clips })
    muted = sound.muted
    mute = () => { sound.setMuted(!sound.muted); muted = sound.muted }
    const calm = testMode || still
    const events: Cue[] = []
    const play = (name: Name) => { if (!testMode) sound.play(name) }
    let view: View<Bet, Round> | undefined
    let disposed = false
    const loop = createLoop({
      fixed: 1 / 60,
      onUpdate(dt) {
        // Reading the rules stops the clock, since the button is out of reach behind them.
        if (help.open) return
        const running = sim.state().phase === 'playing'
        if (tick && running) dispatch(tick)
        if (view!.advance(dt * 1000) && !(tick && running)) {
          loop.stop()
          if (!turns && running) dispatch({ type: 'land' } as Move)
        }
        if (running && sim.state().phase !== 'playing') quiet = performance.now() + 500
      },
      onRender: () => view!.draw(),
    })
    dispatch = input => {
      if (!lab.ready || !view) return
      sim.step(input)
      const cues = sim.events()
      if (!cues.length) return
      const cue = cues[0]!
      events.push(cue)
      table = sim.state()
      view.show(table, cue)
      if (cue === 'refill') { history = []; level = 2 }
      if (['win', 'lose', 'broke'].includes(cue)) {
        history = [{ round: table.round, text: mark(table.last!), won: table.payout > 0 }, ...history].slice(0, 6)
        covered()
      }
      const name = heard?.(cue, table)
      if (name) play(name)
      if (calm && !(tick && table.phase === 'playing')) {
        loop.stop()
        view.finish()
        view.draw()
        if (!testMode && !turns && table.phase === 'playing') dispatch({ type: 'land' } as Move)
      }
      else if (testMode) view.draw()
      else loop.start()
    }
    const held = new Map<string, boolean>()
    const input = createInput({
      keys: { Space: 'go', Enter: 'go', NumpadEnter: 'go', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyF: 'swap', KeyM: 'mute' },
      pad: { south: 'go', up: 'up', down: 'down', left: 'left', right: 'right', west: 'swap', north: 'swap', select: 'mute', start: 'go' },
      repeat: ['up', 'down', 'left', 'right'],
      change(action, down) {
        const again = held.has(action)
        // A held key may run through the stakes, but it never guesses, and a guess never becomes a stake.
        if (down && !again) held.set(action, turns && playing)
        const guess = held.get(action)
        if (!down) held.delete(action)
        if (!down || help.open || !table || again && (guess || turns && playing)) return
        if (action === 'go') act()
        else if (action === 'mute') mute()
        else if (!playing && (action === 'up' || action === 'down')) wager(action === 'up' ? 1 : -1)
        else aim?.(action, send, table)
      },
    })
    function layout() {
      const { width, height } = area.getBoundingClientRect()
      if (width && height) { view?.layout(width, height); view?.draw() }
    }
    const watch = new ResizeObserver(layout)
    const lab = {
      id: rules.id, ready: false, events, seed,
      get phase() { return sim.state().phase },
      state: sim.state, hash: () => hash(sim.state()),
      step(inputs: readonly unknown[]) { if (testMode) for (const one of inputs) dispatch(one as Input<Bet, Move>) },
    }
    window.__lab = lab
    void Promise.all([stage.app, sound.load()]).then(async ([app, report]) => {
      if (disposed) return
      if (report.failed.length) warning = t('Sound unavailable', '聲音無法使用')
      const made = await createView(app, play)
      if (disposed) return made.dispose()
      view = made
      table = sim.state()
      view.show(table, null)
      choose = bet => {
        view!.choose?.(bet)
        if (calm) { view!.finish(); view!.draw() }
        else loop.start()
      }
      choose($state.snapshot(bet) as Bet)
      watch.observe(area)
      layout()
      lab.ready = true
      if (!calm) loop.start()
    }).catch(error => {
      if (disposed) return
      warning = t('Could not start the game', '遊戲無法啟動')
      console.error(error)
    })
    return () => {
      disposed = true
      dispatch = () => {}
      choose = () => {}
      delete window.__lab
      watch.disconnect()
      input.dispose()
      loop.stop()
      view?.dispose()
      sim.dispose()
      sound.dispose()
      stage.dispose()
    }
  }
</script>

<main class={{ ready: table || warning }}>
  <header>
    <Back />
    <p class="balance"><span class="sr">{t('Balance', '點數')}</span>{points(table?.balance ?? 0)}</p>
    <ol aria-label={t('Past rounds', '前幾局的結果')}>
      {#each history as { round, text, won } (round)}<li class={{ won }}>{text}</li>{/each}
    </ol>
    <button class="icon" aria-label={t('How it works', '玩法')} onclick={() => help.showModal()}><Icon name="help" /></button>
    <button class="icon" aria-label={t('Mute', '靜音')} aria-pressed={muted} onclick={() => mute()}><Icon name={muted ? 'muted' : 'sound'} /></button>
  </header>

  <div class="stage" bind:this={area}>
    <canvas {@attach initialise} aria-label={title}></canvas>
    {#if table}{@render over?.(table)}{/if}
  </div>

  <section>
    {@render panel?.(table, send)}
    <div class="controls">
      <div class="stake" role="group" aria-label={t('Stake', '下注')}>
        <button aria-label={t('Lower stake', '減少下注')} disabled={playing || level === 0} onclick={() => wager(-1)}>−</button>
        <span aria-live="polite">{stakes[level]}</span>
        <button aria-label={t('Raise stake', '增加下注')} disabled={playing || level === stakes.length - 1} onclick={() => wager(1)}>+</button>
      </div>
      <button class="go" disabled={!table || (playing ? !main.move : phase === 'ready' && main.off)} onclick={act}>{phase === 'broke' ? t('Start again', '重新開始') : main.label}</button>
    </div>
    <p class="note">{warning || t('Virtual points, no cash value', '虛擬點數，不能兌換')}</p>
  </section>
</main>

<dialog bind:this={help} aria-label={t('How it works', '玩法')}>
  <form method="dialog"><h2>{title}</h2><button class="icon" aria-label={t('Close', '關閉')}><Icon name="close" /></button></form>
  {@render words()}
</dialog>

<style>
  main { position:fixed; inset:0; display:grid; grid-template-rows:auto minmax(0,1fr) auto; opacity:0; transition:opacity .4s;
    padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left) }
  main.ready { opacity:1 }
  header { display:flex; align-items:center; padding:4px 6px }
  .balance { font-size:25px; font-weight:600; line-height:48px; font-variant-numeric:tabular-nums }
  ol { flex:1; min-width:0; height:24px; display:flex; flex-wrap:wrap; justify-content:flex-end; gap:0 12px; margin:0 8px; list-style:none; overflow:hidden; line-height:24px; font-variant-numeric:tabular-nums; opacity:.8 }
  li.won { color:var(--focus); font-weight:600 }
  .stage { position:relative; min-height:0; overflow:hidden }
  canvas { position:absolute; inset:0; width:100%; height:100%; display:block }
  section { width:min(100%,560px); box-sizing:border-box; margin:auto; padding:10px 16px 10px }
  .controls { display:grid; grid-template-columns:1fr 1.25fr; gap:10px; margin-top:10px }
  .controls button { min-height:54px }
  .stake { display:grid; grid-template-columns:48px 1fr 48px; align-items:center; text-align:center; font-size:24px; font-weight:600; font-variant-numeric:tabular-nums; border-radius:4px; box-shadow:0 0 0 1.5px var(--line) inset }
  .stake button { padding:0 }
  .stake button:disabled { opacity:.3 }
  .go { border-radius:4px; background:var(--ink); color:var(--ground); font-size:22px; font-weight:600; white-space:nowrap; font-variant-numeric:tabular-nums }
  .go:disabled { opacity:.35 }
  .note { margin-top:8px; text-align:center; font-size:14px; opacity:.72 }
  :global(dialog p + p) { margin-top:9px }

  @media (max-height:700px) and (orientation:portrait) {
    header { padding-top:0; padding-bottom:0 }
    section { padding:6px 14px 6px }
    .controls { margin-top:6px }
    .controls button { min-height:46px }
    .note { margin-top:4px }
  }
  @media (orientation:landscape) and (max-height:560px) {
    main { grid-template:auto minmax(0,1fr) / minmax(0,1fr) clamp(262px,38%,320px) }
    header { grid-area:1/2; padding:2px 4px 0 }
    ol { display:none }
    .balance { flex:1; font-size:21px }
    .stage { grid-area:1/1/3/2 }
    section { grid-area:2/2; margin:0; padding:2px 12px 8px; display:flex; flex-direction:column; justify-content:flex-end; min-height:0 }
    .controls { grid-template-columns:1fr; gap:6px; margin-top:6px }
    .controls button { min-height:44px }
    .note { margin-top:4px; font-size:13px }
  }
  @media (prefers-reduced-motion:reduce) { main { transition:none } }
</style>
