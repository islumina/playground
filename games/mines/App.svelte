<script lang="ts">
  import { createLoop } from 'aiecsjs/loop'
  import { hash } from '../../src/core/hash'
  import { testMode } from '../../src/core/lab'
  import { createSound, createStage } from '../../src/platform/public'
  import Icon from '../../src/ui/Icon.svelte'
  import { height, levels, width, type Level } from './rules'
  import { createSim, type Cue, type Input, type State } from './sim'
  import { createView } from './view'
  import { explain } from './words'
  import Back from '../../src/ui/Back.svelte'
  import { t, zh } from '../../src/ui/locale'

  const query = new URLSearchParams(location.search), asked = query.get('seed')
  const seed = asked !== null && /^\d{1,10}$/.test(asked) ? Number(asked) >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0]!
  const wanted = Number(query.get('level') ?? 0)
  const first = (wanted === 1 || wanted === 2 ? wanted : 0) satisfies Level

  let board = $state.raw<State>()
  let marking = $state(false)
  let cursor = $state(-1)
  let seconds = $state(0)
  let muted = $state(false)
  let warning = $state('')
  let area: HTMLElement
  let help: HTMLDialogElement
  const phase = $derived(board?.phase ?? 'loading')
  const left = $derived((board?.mines.length || levels[board?.level ?? first].mines) - (board?.flags.length ?? 0) - (phase === 'hit' ? 1 : 0))
  const clock = $derived(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`)
  const words = $derived.by(() => {
    if (!board) return ''
    if (zh) {
      if (phase === 'won') return `${clock} 完成` + (board.slips ? `，踩錯 ${board.slips} 次` : '') + (board.hints ? `，提示 ${board.hints} 次` : '')
      if (!board.open.length) return '隨便翻一格，每一盤都不用猜。'
      return explain(board) || (board.flags.length ? '' : '長按可以插旗。')
    }
    const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
    if (phase === 'won') return `Solved in ${clock}` + (board.slips ? `, ${plural(board.slips, 'slip')}` : '') + (board.hints ? `, ${plural(board.hints, 'hint')}` : '')
    if (!board.open.length) return 'Open any tile. No board needs a guess.'
    return explain(board) || (board.flags.length ? '' : 'Hold a tile to flag it as a mine.')
  })

  let dispatch: (input: Input, from?: number) => void = () => {}
  let mute = () => {}
  let press = (_event: PointerEvent) => {}
  let release = (_event: PointerEvent) => {}
  let cancel = () => {}
  let paint = () => {}
  let turned = () => false

  const deal = (level: Level) => dispatch({ type: 'deal', seed: (board!.seed + 1) >>> 0, level })
  function act(cell: number, flag: boolean) {
    if (phase !== 'playing' || cell < 0) return
    if (flag && !board!.open.includes(cell)) dispatch({ type: 'flag', cell })
    else dispatch({ type: 'open', cell }, cell)
  }
  const main = () => phase === 'hit' ? dispatch({ type: 'back' }) : phase === 'won' ? deal(board!.level) : dispatch({ type: 'hint' })
  function key(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || help.open) return
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key]
    if (step) {
      if (cursor < 0) cursor = Math.floor(height / 2) * width + Math.floor(width / 2)
      else {
        const [a, b] = turned() ? [step[1]!, step[0]!] : [step[0]!, -step[1]!]
        const x = cursor % width + a, y = Math.floor(cursor / width) + b
        if (x >= 0 && x < width && y >= 0 && y < height) cursor = y * width + x
      }
      paint()
    } else switch (event.key) {
      case ' ': case 'Enter':
        if (event.target instanceof HTMLButtonElement) return
        if (!event.repeat) phase === 'playing' ? act(cursor, false) : main()
        break
      case 'f': case 'F': act(cursor, true); break
      case 'h': case 'H': if (phase === 'playing') main(); break
      case 'n': case 'N': if (board) deal(board.level); break
      case 'm': case 'M': mute(); break
      case '?': help.showModal(); break
      default: return
    }
    event.preventDefault()
  }

  function initialise(canvas: HTMLCanvasElement) {
    const stage = createStage(canvas, { width: innerWidth, height: innerHeight, background: 0xdedad1 })
    const sim = createSim(seed, first)
    const sound = createSound({ storageKey: 'mines.muted', clips: {
      open: [{ frequency: 1250, glide: 900, duration: .05, gain: .16, noise: .2, harmonics: [1, .5, .3], attack: .001, release: .045 }],
      sweep: [0, 1, 2, 3, 4].map(i => ({ frequency: 1000 + i * 130, glide: 850, start: i * .055, duration: .05, gain: .12, noise: .2, harmonics: [1, .5, .3], attack: .001, release: .045 })),
      flag: [{ frequency: 520, duration: .07, gain: .16, harmonics: [1, .3, .2], attack: .001, release: .06 }],
      mine: [{ frequency: 130, glide: 45, duration: .6, gain: .5, noise: .4, harmonics: [1, .5], attack: .002, release: .5 }],
      won: [523, 659, 784].map((frequency, i) => ({ frequency, start: i * .11, duration: .6, gain: .12, harmonics: [1, .3, .15], release: .5 })),
    } })
    muted = sound.muted
    mute = () => { sound.setMuted(!sound.muted); muted = sound.muted }
    const events: Cue[] = []
    let view: Awaited<ReturnType<typeof createView>> | undefined
    let disposed = false, held: ReturnType<typeof setTimeout> | undefined, down: { cell: number, id: number } | undefined, started = 0
    const loop = createLoop({
      fixed: 1 / 60,
      onUpdate(dt) { if (view!.advance(dt * 1000)) loop.stop() },
      onRender: () => view!.draw(),
    })
    const tick = setInterval(() => { if (started && phase === 'playing') seconds = Math.floor((performance.now() - started) / 1000) }, 250)
    paint = () => view?.show(board, cursor)
    turned = () => view?.sideways ?? false
    dispatch = (input, from = -1) => {
      if (!lab.ready || !view) return
      const before = sim.state().open.length
      sim.step(input)
      const cues = sim.events()
      if (!cues.length) return
      events.push(...cues)
      board = sim.state()
      const cue = cues[0]!
      if (cue === 'open' && !started) started = performance.now()
      if (cue === 'deal') { started = 0; seconds = 0; cursor = -1 }
      if (cue === 'won' && started) seconds = Math.floor((performance.now() - started) / 1000)
      if (cue === 'open') sound.play(board.open.length - before > 3 ? 'sweep' : 'open')
      else if (cue === 'flag' || cue === 'unflag' || cue === 'hint') sound.play('flag')
      else if (cue === 'mine' || cue === 'won') sound.play(cue)
      view.show(board, cursor, from)
      if (from < 0) return
      if (testMode || matchMedia('(prefers-reduced-motion:reduce)').matches) { view.finish(); view.draw() }
      else loop.start()
    }
    const drop = () => { clearTimeout(held); held = undefined; down = undefined }
    // A long press flags, a short one opens, so both work without the switch.
    press = event => {
      const at = view?.hit(event.clientX, event.clientY) ?? -1
      if (cursor >= 0) { cursor = -1; paint() }
      drop()
      if (at < 0 || !event.isPrimary) return
      if (event.button === 2) return act(at, true)
      if (event.button) return
      down = { cell: at, id: event.pointerId }
      if (!marking && !board?.open.includes(at)) held = setTimeout(() => { drop(); navigator.vibrate?.(15); act(at, true) }, 380)
    }
    release = event => {
      const from = down
      drop()
      if (from && from.id === event.pointerId && view?.hit(event.clientX, event.clientY) === from.cell) act(from.cell, marking)
    }
    cancel = drop
    function layout() {
      const { x, y, width, height } = area.getBoundingClientRect()
      view?.layout({ x: 0, y: 0, width: innerWidth, height: innerHeight }, { x, y, width, height })
    }
    const watch = new ResizeObserver(layout)
    const lab = {
      id: 'mines', ready: false, events, seed,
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
      board = sim.state()
      watch.observe(area)
      layout()
      paint()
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
      drop()
      clearInterval(tick)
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
<canvas {@attach initialise} aria-label={t('Board','盤面')} onpointerdown={event => press(event)} onpointerup={event => release(event)}
  onpointercancel={() => cancel()} oncontextmenu={event => event.preventDefault()}></canvas>
<main class={{ ready: board }}>
  <header>
    <Back />
    <div class="levels" role="group" aria-label={t('Level','難度')}>
      {#each levels as { name }, i (i)}
        <button aria-pressed={(board?.level ?? first) === i} onclick={() => { if (i !== board?.level) deal(i as Level) }}>{name}</button>
      {/each}
    </div>
    <button class="icon" aria-label={t('How it works','玩法')} onclick={() => help.showModal()}><Icon name="help" /></button>
    <button class="icon" aria-label={t('Mute','靜音')} aria-pressed={muted} onclick={() => mute()}><Icon name={muted ? 'muted' : 'sound'} /></button>
  </header>
  <div class="board" bind:this={area}></div>
  <section>
    <p class="words" role="status">{warning || words}</p>
    <div class="row">
      <p><b>{left}</b> {t('mines','地雷')}</p>
      <p><b>{clock}</b></p>
      <button class="icon mode" aria-label={t('Tap places flags','點一下就插旗')} aria-pressed={marking} disabled={phase !== 'playing'} onclick={() => { marking = !marking }}><Icon name="flag" /></button>
      <button class="go" disabled={!board || phase === 'playing' && (!board.open.length || !!board.hint)} onclick={main}>
        {phase === 'hit' ? t('Take it back','退回一步') : phase === 'won' ? t('New board','下一盤') : t('Hint','提示')}
      </button>
    </div>
  </section>
</main>

<dialog bind:this={help} aria-label={t('How it works','玩法')}>
  <form method="dialog"><h2>{t('No-guess mines','不用猜的踩地雷')}</h2><button class="icon" aria-label={t('Close','關閉')}><Icon name="close" /></button></form>
  <ul>
    <li>{t('A number counts the mines in the eight cells around it. Open every tile that is not a mine.','數字是周圍八格的地雷數。把不是地雷的格子全部翻開。')}</li>
    <li>{t('Tap opens, a long press flags. Tap a number that has all its flags to open the rest around it.','點一下翻開，長按插旗。數字旁的旗子插滿後，點數字會翻開其餘的格子。')}</li>
    <li>{t('Every board can be finished by reasoning alone. Easy boards need one clue at a time, the others also two together. Near the end, count the mines that are left.','每一盤都能靠推理解完。簡單的一次看一個數字，其他難度有時要兩個一起看。快結束時，數一數剩下的地雷。')}</li>
    <li>{t('Open a mine and you see a step that could have been proven. Take it back and carry on.','踩到地雷時，會告訴你哪一步其實推得出來。退回一步就能繼續。')}</li>
  </ul>
</dialog>

<style>
  :global(:root) { --ground:#e4e0d8; --ink:#26211b; --focus:#b03022 }
  canvas { position:fixed; inset:0; width:100%; height:100%; touch-action:none }
  main { position:fixed; inset:0; display:grid; grid-template-rows:auto minmax(0,1fr) auto; opacity:0; transition:opacity .4s; pointer-events:none;
    padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left) }
  main.ready { opacity:1 }
  header,section { pointer-events:auto }
  header { display:flex; align-items:center; padding:4px 6px 4px 8px }
  .levels { flex:1; font-size:19px }
  .levels button { padding:0 10px }
  .levels [aria-pressed=true] { font-weight:600; text-decoration:underline; text-decoration-thickness:2px; text-underline-offset:6px }
  .board { margin:0 2px }
  section { width:min(100%,560px); box-sizing:border-box; margin:auto; padding:2px 16px 16px }
  .words { min-height:44px; display:flex; align-items:center; justify-content:center; text-align:center; font-size:18px; line-height:21px; text-wrap:balance }
  .row { display:grid; grid-template-columns:auto 1fr 56px minmax(120px,auto); gap:14px; align-items:center; font-size:18px }
  b { font-weight:600; font-size:27px; font-variant-numeric:tabular-nums }
  .row button { min-height:54px; border-radius:3px }
  .mode { box-shadow:0 0 0 1.5px var(--ink) inset }
  .mode[aria-pressed=true] { background:var(--focus); color:#fff; box-shadow:none }
  .mode:disabled { opacity:.35 }
  .go { background:var(--ink); color:#f6f2ea; font-size:21px; font-weight:600; white-space:nowrap }
  .go:disabled { background:#26211b59 }

  @media (max-width:340px) { .levels { font-size:15px } .levels button { padding:0 } .row { gap:8px } }
  @media (max-height:700px) and (orientation:portrait) {
    header { padding-top:0; padding-bottom:0 }
    section { padding-bottom:8px }
    .words { min-height:40px; font-size:17px; line-height:19px }
    .row button { min-height:46px }
  }
  @media (orientation:landscape) and (max-height:560px) {
    /* The board comes first: its tiles need 44 px, the panel takes what is left. */
    main { grid-template:auto minmax(0,1fr) / minmax(0,1fr) clamp(160px,calc(100vw - 506px),214px) }
    header { grid-area:1/2; flex-wrap:wrap; justify-content:flex-end; padding:4px 8px 0 6px }
    .levels { flex-basis:100%; display:flex; justify-content:space-between }
    .levels { font-size:17px }
    .levels button { padding:0 4px }
    .board { grid-area:1/1/3/2; margin:4px 0 4px 4px }
    section { grid-area:2/2; margin:0; padding:0 12px 12px 10px; display:flex; flex-direction:column; justify-content:flex-end; gap:8px }
    .words { font-size:17px; line-height:19px }
    .row { grid-template-columns:1fr 1fr; gap:6px 8px }
    .row button { grid-column:1/-1; width:100%; min-height:44px }
    .row p:nth-child(2) { text-align:right }
  }
  @media (prefers-reduced-motion:reduce) { main { transition:none } }
</style>
