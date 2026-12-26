<script lang="ts">
  import { createLoop } from 'aiecsjs/loop'
  import { hash } from '../../src/core/hash'
  import { testMode } from '../../src/core/lab'
  import { createSound, createStage } from '../../src/platform/public'
  import { lines, pays, stakes, unit, wins, winners, type Side } from './rules'
  import { createSim, type Cue, type Input, type State } from './sim'
  import { createView } from './view'
  import Back from '../../src/ui/Back.svelte'
  import { t } from '../../src/ui/locale'

  const asked = new URLSearchParams(location.search).get('seed')
  const seed = asked !== null && /^\d{1,10}$/.test(asked) ? Number(asked) >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0]!
  const money = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2 })
  const points = (n: number) => money.format(n / unit)
  const two = (n: number) => String(n).padStart(2, '0')

  let table = $state.raw<State>()
  let side = $state<Side>('over')
  let line = $state(50)
  let level = $state(3)
  let history = $state.raw<{ round: number, result: number, won: boolean }[]>([])
  let muted = $state(false)
  let warning = $state('')
  let area: HTMLElement
  const phase = $derived(table?.phase ?? 'loading')
  const chance = $derived(winners(side, line))
  const stake = $derived(stakes[level]!)
  const shown = $derived(phase === 'rolling' ? null : table?.last ?? null)
  // The balance falls when the dice leave the hand and rises when they stop.
  const range = $derived(side === 'over' ? two(line) + '–99' : '00–' + two(line - 1))

  let dispatch: (input: Input) => void = () => {}
  let mute = () => {}
  function aim(to: number) { line = Math.min(lines[side].max, Math.max(lines[side].min, to)) }
  function flip() {
    if (phase === 'rolling') return
    side = side === 'over' ? 'under' : 'over'
    line = 100 - line
  }
  function covered() {
    while (level > 0 && table && stakes[level]! * unit > table.balance) level--
  }
  function wager(by: number) {
    level = Math.min(stakes.length - 1, Math.max(0, level + by))
    covered()
  }
  function act() {
    if (phase === 'broke') return dispatch({ type: 'refill' })
    if (phase === 'rolling') return dispatch({ type: 'land' })
    covered()
    dispatch({ type: 'roll', side, line, stake })
  }
  function key(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const step = event.shiftKey ? 10 : 1
    switch (event.key) {
      case ' ': case 'Enter':
        if (event.target instanceof HTMLButtonElement && !event.target.matches('.roll')) return
        if (!event.repeat) act()
        break
      case 'ArrowLeft': if (phase !== 'rolling') aim(line - step); break
      case 'ArrowRight': if (phase !== 'rolling') aim(line + step); break
      case 'ArrowUp': if (phase !== 'rolling') wager(1); break
      case 'ArrowDown': if (phase !== 'rolling') wager(-1); break
      case 'f': case 'F': flip(); break
      case 'm': case 'M': mute(); break
      default: return
    }
    event.preventDefault()
  }

  function initialise(canvas: HTMLCanvasElement) {
    const stage = createStage(canvas, { width: innerWidth, height: innerHeight, background: 0x120c09 })
    const sim = createSim(seed)
    const sound = createSound({ storageKey: 'dice.muted', clips: {
      knock: [
        { frequency: 230, glide: 95, duration: .07, gain: .34, noise: .35, attack: .001, release: .06 },
        { frequency: 1900, glide: 1300, duration: .018, gain: .12, noise: .5, attack: .001, release: .012 },
      ],
      win: [
        { frequency: 659, duration: .5, gain: .1, release: .45, harmonics: [1, .3, .12] },
        { frequency: 988, start: .09, duration: .7, gain: .1, release: .62, harmonics: [1, .3, .12] },
      ],
      out: [{ frequency: 196, glide: 131, duration: .5, gain: .16, release: .4, harmonics: [1, .4] }],
    } })
    muted = sound.muted
    mute = () => { sound.setMuted(!sound.muted); muted = sound.muted }
    const events: Cue[] = []
    let view: Awaited<ReturnType<typeof createView>> | undefined
    let disposed = false, strike = 0
    const loop = createLoop({
      fixed: 1 / 60,
      onUpdate(dt) {
        const { hits, still } = view!.advance(dt * 1000)
        if (hits) sound.play('knock', { volume: [.9, .6, .4, .3][Math.min(3, strike++)]! })
        if (!still) return
        loop.stop()
        dispatch({ type: 'land' })
      },
      onRender: () => view!.draw(),
    })
    dispatch = input => {
      if (!lab.ready || !view) return
      sim.step(input)
      const cues = sim.events()
      if (!cues.length) return
      events.push(...cues)
      table = sim.state()
      const last = table.last!
      for (const cue of cues) {
        if (cue === 'throw') {
          strike = 0
          view.start((seed + table.round) >>> 0, last)
          if (testMode) view.advance(520)
        } else if (cue === 'refill') {
          history = []
          level = 3
        } else {
          loop.stop()
          view.finish()
          history = [{ round: table.round, result: last.result, won: wins(last.side, last.line, last.result) }, ...history].slice(0, 8)
          if (cue === 'win') sound.play('win')
          if (cue === 'broke') sound.play('out')
        }
      }
      view.draw()
      if (!testMode && table.phase === 'rolling') loop.start()
    }
    function layout() {
      const { x, y, width, height } = area.getBoundingClientRect()
      view?.layout({ x: 0, y: 0, width: innerWidth, height: innerHeight }, { x, y, width, height })
    }
    const watch = new ResizeObserver(layout)
    const lab = {
      id: 'dice', ready: false, events, seed,
      get phase() { return sim.state().phase },
      state: sim.state, hash: () => hash(sim.state()),
      step(inputs: readonly unknown[]) { if (testMode) for (const input of inputs) dispatch(input as Input) },
    }
    window.__lab = lab
    void Promise.all([stage.app, sound.load()]).then(async ([app, report]) => {
      if (disposed) return
      if (report.failed.length) warning = t('Sound unavailable','聲音無法使用')
      const made = await createView(app)
      if (disposed) return made.dispose()
      view = made
      watch.observe(area)
      layout()
      table = sim.state()
      lab.ready = true
    }).catch(error => {
      if (disposed) return
      warning = t('Could not start the game','遊戲無法啟動')
      console.error(error)
    })
    return () => {
      disposed = true
      dispatch = () => {}
      delete window.__lab
      watch.disconnect()
      loop.stop()
      view?.dispose()
      sim.dispose()
      sound.dispose()
      stage.dispose()
    }
  }
</script>

<svelte:window onkeydown={key} />
<canvas {@attach initialise} aria-label={t('Dice tray','骰盤')}></canvas>
<main class={{ ready: table }}>
  <header>
    <Back />
    <p class="balance"><span class="sr">{t('Balance','點數')}</span>{points(table?.balance ?? 0)}</p>
    <ol aria-label={t('Past rolls','前幾次的結果')}>
      {#each history as { round, result, won } (round)}<li class={{ won }}>{two(result)}</li>{/each}
    </ol>
    <button class="icon" aria-label={t('Mute','靜音')} aria-pressed={muted} onclick={() => mute()}>
      <svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />{#if muted}<path d="m16 9.5 5 5m0-5-5 5" />{:else}<path d="M15.5 9a4.5 4.5 0 0 1 0 6m2.5-8.5a8 8 0 0 1 0 11" />{/if}</svg>
    </button>
  </header>

  <div class="tray" bind:this={area}>
    <output aria-live="polite" class={{ won: shown?.payout }}>
      {#if shown}{two(shown.result)}{#if shown.payout}<b>+{points(shown.payout)}</b>{/if}{/if}
    </output>
  </div>

  <section>
    <div class={['rail', side]} style:--line={line + '%'}>
      <input type="range" min="0" max="100" aria-label={t('Line','分界')} aria-valuetext={t('Wins on ','贏的範圍 ') + range}
        value={line} disabled={phase === 'rolling'}
        oninput={event => { aim(event.currentTarget.valueAsNumber); event.currentTarget.value = String(line) }}>
      {#if shown}<i class={{ won: shown.payout }} style:left={shown.result + .5 + '%'}></i>{/if}
    </div>
    <dl>
      <div><dt>{t('Wins on','贏的範圍')}</dt><dd>{range}</dd></div>
      <div><dt>{t('Chance','機率')}</dt><dd>{chance}%</dd></div>
      <div><dt>{t('Pays','倍數')}</dt><dd>×{(pays(chance) / unit).toFixed(2)}</dd></div>
    </dl>
    <div class="controls">
      <button class="icon" aria-label={t('Swap winning side','換邊')} disabled={phase === 'rolling'} onclick={flip}>
        <svg viewBox="0 0 24 24"><path d="M7 7h13m0 0-3.5-3.5M20 7l-3.5 3.5M17 17H4m0 0 3.5-3.5M4 17l3.5 3.5" /></svg>
      </button>
      <div class="stake" role="group" aria-label={t('Stake','下注')}>
        <button aria-label={t('Lower stake','減少下注')} disabled={phase === 'rolling' || level === 0} onclick={() => wager(-1)}>−</button>
        <span aria-live="polite">{stake}</span>
        <button aria-label={t('Raise stake','增加下注')} disabled={phase === 'rolling' || level === stakes.length - 1} onclick={() => wager(1)}>+</button>
      </div>
      <button class="roll" disabled={!table} onclick={act}>{phase === 'broke' ? t('Start again','重新開始') : t('Roll','擲骰')}</button>
    </div>
    <p class="note">{t('Virtual points, no cash value','虛擬點數，不能兌換')}</p>
    {#if warning}<p role="alert">{warning}</p>{/if}
  </section>
</main>

<style>
  :global(html) { background:#120c09; overscroll-behavior:none }
  :global(body) { margin:0; color:#f1e6d0; font:15px/1.3 system-ui,sans-serif; -webkit-tap-highlight-color:transparent; user-select:none; -webkit-user-select:none }
  canvas { position:fixed; inset:0; width:100%; height:100% }
  main { position:fixed; inset:0; display:grid; grid-template-rows:auto minmax(0,1fr) auto; opacity:0; transition:opacity .4s;
    padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left) }
  main.ready { opacity:1 }
  .sr { position:absolute; clip-path:inset(50%); width:1px; height:1px; overflow:hidden }
  p,ol,dl,dd { margin:0; padding:0 }
  .balance,dd,output,li,.stake span,.roll { font-family:Forum,serif; font-variant-numeric:tabular-nums lining-nums }

  header { display:flex; align-items:center; gap:16px; padding:10px 12px 10px 4px; background:linear-gradient(#120c09cc,transparent) }
  .balance { font-size:30px; line-height:44px }
  ol { flex:1; display:flex; justify-content:flex-end; gap:12px; list-style:none; overflow:hidden; font-size:19px; line-height:24px; color:#f1e6d08c }
  li.won { color:#ffcf7d }
  li:first-child { font-size:23px }

  .tray { position:relative }
  output { position:absolute; inset:auto 0 0; text-align:center; font-size:40px; line-height:44px; color:#f1e6d0b8; text-shadow:0 1px 10px #120c09 }
  output.won { color:#ffcf7d }
  b { font-weight:400; font-size:28px; margin-left:14px }

  section { width:min(100% - 40px,520px); margin:auto; padding:14px 0 18px; position:relative }
  section::before { content:''; position:absolute; inset:-30px -100vw -60px; background:linear-gradient(transparent,#120c09d9 45%); z-index:-1 }
  .rail { position:relative; height:44px; margin:0 14px;
    --win:#d9a24e; --loss:#f1e6d02e;
    background:linear-gradient(90deg,var(--loss) var(--line),var(--win) var(--line)) 0 50%/100% 6px no-repeat }
  .rail.under { background-image:linear-gradient(90deg,var(--win) var(--line),var(--loss) var(--line)) }
  .rail::after { content:''; position:absolute; inset:32px 0 6px; opacity:.4; pointer-events:none;
    background:repeating-linear-gradient(90deg,#f1e6d0 0 1px,transparent 1px 10%); border-right:1px solid }
  input { appearance:none; -webkit-appearance:none; position:absolute; inset:0 -14px; width:calc(100% + 28px); height:44px; margin:0; background:none; cursor:grab; touch-action:none }
  input::-webkit-slider-thumb { -webkit-appearance:none; width:28px; height:28px; border-radius:50%; border:0; background:#f1e6d0; box-shadow:0 0 0 7px #120c09 inset,0 0 0 1px #f1e6d0,0 3px 8px #0009 }
  input::-moz-range-thumb { width:28px; height:28px; border-radius:50%; border:0; background:#f1e6d0; box-shadow:0 0 0 7px #120c09 inset,0 0 0 1px #f1e6d0,0 3px 8px #0009 }
  i { position:absolute; top:4px; width:0; height:0; margin-left:-6px; border:6px solid transparent; border-top:9px solid #f1e6d0a8; pointer-events:none }
  i.won { border-top-color:#ffcf7d }

  dl { display:grid; grid-template-columns:repeat(3,1fr); margin:8px 0 16px; text-align:center }
  dl div:first-child { text-align:left }
  dl div:last-child { text-align:right }
  dt { font-size:13px; color:#f1e6d0a6 }
  dd { font-size:30px; line-height:34px }

  button { font:inherit; color:inherit; border:0; background:none; min-width:48px; min-height:52px; border-radius:8px; cursor:pointer; touch-action:manipulation }
  button:disabled { opacity:.35; cursor:default }
  button:focus-visible, input:focus-visible { outline:2px solid #ffcf7d; outline-offset:2px }
  .icon svg { display:block; width:24px; margin:auto; fill:none; stroke:currentColor; stroke-width:1.6; stroke-linecap:round; stroke-linejoin:round }
  .controls { display:grid; grid-template-columns:52px 1.1fr 1.2fr; gap:10px }
  .controls .icon,.stake { box-shadow:0 0 0 1px #f1e6d040 inset; border-radius:8px }
  .stake { display:grid; grid-template-columns:48px 1fr 48px; align-items:center; text-align:center; font-size:25px }
  .roll { background:#ecdcba; color:#21140d; font-size:27px }
  .roll:active { background:#fff1d2 }
  .note { margin-top:10px; text-align:center; font-size:13px; color:#f1e6d0a6 }
  [role=alert] { text-align:center; margin-top:10px }

  @media (orientation:landscape) and (max-height:560px) {
    main { grid-template:auto minmax(0,1fr) / minmax(0,1fr) minmax(300px,38%) }
    header { grid-column:1/3; background:none }
    .tray { grid-area:1/1/3/2 }
    output { bottom:17% }
    header { grid-area:1/1/2/3; z-index:1 }
    ol { justify-content:flex-end }
    section { grid-area:2/2; width:auto; margin:auto 20px auto 0; padding:0 }
    section::before { inset:-50vh -60px -50vh -40px; background:linear-gradient(90deg,transparent,#120c09d9 30%) }
  }
  @media (prefers-reduced-motion:reduce) { main { transition:none } }
</style>
