<script lang="ts">
  import { onDestroy } from 'svelte'
  import { createInput } from '../../src/input'
  import { bindings, movement } from './controls'
  import { createEmitter } from 'aieventjs'
  import { createSound, createStage } from '#platform'
  import { hash } from '../../src/core/hash'
  import { testMode } from '../../src/core/lab'
  import { createRunner } from '../../src/core/runner'
  import Shell from '../../src/ui/Shell.svelte'
  import { pickName, t } from '../../src/ui/locale'
  import { height, levels, width } from './levels'
  import { createSim, physics, type Cue, type Input, type State } from './sim'
  import { createView } from './view'

  const titles = { title: t('Sky Post','平台'), playing: '', paused: t('Paused','暫停'), dead: t('Missed landing','失足了'),
    cleared: t('Gate reached','抵達大門'), finished: t('All four gates reached!','四關全部完成！') }
  const names = ['日出碼頭', '風鈴草階梯', '燈籠渡口', '雲之冠']
  let board = $state.raw<State>()
  let muted = $state(false)
  let warning = $state('')
  let sound: ReturnType<typeof effects> | undefined
  const phase = $derived(board?.phase ?? 'title')
  const level = $derived(levels[board?.level ?? 0]!)
  const coins = $derived(level.coins.filter((_,i) => (board?.coins ?? 0) & (1<<i)).length)

  function effects() {
    return createSound<Cue>({ storageKey: 'platformer.muted', clips: {
      start: [{ frequency: 350, glide: 670, duration: .18 }],
      jump: [{ frequency: 270, glide: 760, duration: .13 }],
      coin: [{ frequency: 980, glide: 1500, duration: .11 }],
      stomp: [{ frequency: 170, glide: 70, duration: .12, noise: .2 }],
      flag: [{ frequency: 530, glide: 870, duration: .27 }],
      death: [{ frequency: 320, glide: 65, duration: .36, noise: .12 }],
      clear: [{ frequency: 430, glide: 1280, duration: .46, release: .3 }],
    } })
  }
  function toggle() { muted = !muted; sound?.setMuted(muted) }
  let send: (input: Input) => void = () => {}
  const input = createInput({ ...bindings, change(action, down) {
    if (!down) return
    if (action === 'pause' || action === 'start' && phase === 'playing') send('pause')
    else if (action === 'next' || action === 'start' || action === 'main' && phase !== 'playing') {
      if (action === 'main') input.reset()
      send(phase === 'paused' ? 'pause' : 'next')
    }
  } })
  onDestroy(input.dispose)
  function valid(value: unknown): value is Input {
    return typeof value === 'string' && ['next','pause','left','right','jump','leftJump','rightJump','idle'].includes(value)
  }
  function initialise(canvas: HTMLCanvasElement) {
    const stage = createStage(canvas, { width, height, background: 0x211c40 })
    const audio = effects()
    sound = audio
    muted = audio.muted
    const bus = createEmitter<{ cue: Cue }>()
    bus.on('cue', cue => { audio.play(cue) })
    const events: Cue[] = []
    const sim = createSim()
    let view: ReturnType<typeof createView> | undefined
    let disposed = false
    const recording = new URLSearchParams(location.search).get('tape') === '1' ? { tape: Array<Input>() } : {}
    const runner = createRunner(sim, {
      ...recording,
      fixed: 1 / physics.hz, input: () => movement(input.sample()),
      events(batch) {
        const state = sim.state()
        view?.advance(state)
        if (batch.length || board?.phase !== state.phase) board = state
        events.push(...batch)
        for (const cue of batch) bus.emit('cue',cue)
      },
      render(alpha) { view?.render(alpha) },
    })
    send = input => { if (lab.ready) runner.step([input]) }
    const lab = {
      ...recording,
      id: 'platformer', ready: false, events, state: sim.state, hash: () => hash(sim.state()),
      get phase() { return sim.state().phase },
      step(inputs: readonly unknown[]) {
        if (!testMode) return
        if (!Array.isArray(inputs) || inputs.length > 10000) throw TypeError('Invalid inputs')
        const batch: unknown[] = [...inputs]
        if (!batch.every(valid)) throw TypeError('Invalid inputs')
        if (lab.ready) runner.step(batch)
      },
    }
    window.__lab = lab
    void Promise.all([stage.app,audio.load()]).then(([app,report]) => {
      if (disposed) return
      if (report.failed.length) warning = t('Sound unavailable','聲音無法使用')
      view = createView(app)
      board = sim.state()
      view.advance(board)
      view.render(1)
      lab.ready = true
      if (!testMode) runner.start()
    }).catch(error => {
      if (!disposed) { warning = t('Could not start the game','無法開始遊戲'); console.error(error) }
    })
    return () => {
      disposed = true
      send = () => {}
      delete window.__lab
      runner.dispose()
      bus.dispose()
      audio.dispose()
      view?.dispose()
      stage.dispose()
    }
  }
</script>

<svelte:window onblur={() => { if (phase === 'playing') send('pause') }} />
<Shell title={t('Sky Post','平台')} {muted} {toggle}>
  <main>
    <section>
      <div><small>{t('ROUTE','關卡')} 0{(board?.level ?? 0)+1} / 04</small><h2>{pickName(level.name,board?.level ?? 0,names)}</h2></div>
      <b>◉ {coins}/{level.coins.length}</b>
      <button disabled={phase !== 'playing' && phase !== 'paused'} onclick={() => send('pause')}>
        {phase === 'paused' ? t('Resume','繼續') : t('Pause','暫停')} <kbd>P</kbd>
      </button>
    </section>
    <div class="scene">
      <canvas {@attach phase === 'playing' ? input.area : undefined} {@attach initialise} aria-label={t('Sky Post platformer','平台遊戲畫面')}></canvas>
      {#if phase !== 'playing'}
        <article aria-live="polite">
          <h1>{titles[phase]}</h1>
          <button class="primary" disabled={!board} onclick={() => send(phase === 'paused' ? 'pause' : 'next')}>
            {!board ? t('Loading','載入中') : phase === 'paused' ? t('Resume','繼續') : phase === 'dead' ? board.saved ? t('From flag','從旗子繼續') : t('Retry','再試一次') :
              phase === 'finished' ? t('Play again','再玩一次') : phase === 'cleared' ? t('Next route','下一關') : t('Start','開始')} ↵
          </button>
        </article>
      {/if}
    </div>
    <nav aria-label={t('Controls','控制')}>
      {#each (['left','right','jump'] as const) as action,i (action)}
        <button aria-label={[t('left A','左 A'),t('right D','右 D')][i]} {@attach input.touch(action, { follow:action === 'left' || action === 'right' })}>
          {['←','→',t('Jump ↑','跳 ↑')][i]} <kbd>{['A','D',t('Space','空白鍵')][i]}</kbd>
        </button>
      {/each}
    </nav>
    <p>{t('Reach the gold gate. Drag left half to run, hold right to jump. Pad: stick + A. Stomp red bugs from above.','抵達金色大門。左半拖曳跑動，右半按住跳高。手把用搖桿和 A，從上方踩紅色蟲子。')}</p>
    <p>{t('Flags save your place. You keep coins on retry.','碰到旗子會存檔，重來時金幣還在。')}</p>
    {#if warning}<p role="alert">{warning}</p>{/if}
  </main>
</Shell>

<style>
  :global(body) { margin:auto; width:min(94%,840px); background:#17142b; color:#fff3cc;
    font:16px system-ui,sans-serif; font-variant-numeric:tabular-nums }
  main { width:min(100%,max(360px,calc((100dvh - 308px) * 1.6))); max-width:100%; margin:1vh auto }
  section,nav { display:flex; align-items:center; gap:12px; margin:14px 0 }
  section div { flex:1 }
  small { font:bold 12px monospace; letter-spacing:2px; color:#59f5ce }
  h2 { margin:0; font-size:clamp(17px,3vw,25px) }
  b { color:#ffdb58; font-size:18px }
  button { font:bold 16px system-ui; color:inherit; border:none; border-radius:14px; background:#39305b;
    min-height:44px; padding:12px; cursor:pointer; user-select:none; touch-action:none; box-shadow:0 4px #100d21 }
  button:active { background:#675187; transform:translateY(2px) }
  button:disabled { opacity:.5 }
  nav button { width:24%; font-size:23px; min-height:64px }
  nav button:last-child { flex:1; background:#23726f }
  kbd { font-size:13px }
  .scene { position:relative; overflow:hidden; border-radius:18px; outline:2px solid #514471 }
  canvas { display:block; width:100%; aspect-ratio:8/5 }
  article { position:absolute; top:10%; left:50%; transform:translateX(-50%); text-align:center;
    background:#211c40f5; border-radius:20px; padding:clamp(12px,3vw,30px); min-width:54%; border:2px solid #ffdb58 }
  h1 { margin:0 0 12px; font-size:clamp(20px,4vw,42px); line-height:1.05; letter-spacing:-1px }
  .primary { background:#ffdb58; color:#211c40; min-width:140px }
  p { text-align:center; font-size:14px; margin:5px 0; color:#decff5 }
  @media(max-width:540px) {
    main { margin-top:8vh }
    kbd { display:none }
    nav { margin:24px 0 }
    nav button { min-height:78px }
  }
  @media(orientation:landscape) and (max-height:500px) {
    main { display:grid; grid-template-columns:minmax(0,1fr) 240px; gap:12px 20px; margin:auto;
      width:min(100%,calc((var(--room) - 8px)*1.6 + 260px)); align-items:center }
    .scene { grid-area:1/1/3/2 }
    section { flex-wrap:wrap; align-self:end; margin:0 }
    section div { flex-basis:100% }
    nav { align-self:start; margin:0 }
    nav button { font-size:19px; padding:6px }
    kbd,p:not([role]) { display:none }
    h2 { font-size:21px }
    h1 { font-size:24px }
    article { padding:12px }
  }
</style>
