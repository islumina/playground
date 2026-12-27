<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import { createInput } from '../../src/input'
  import { bindings, lanes } from './controls'
  import Shell from '../../src/ui/Shell.svelte'
  import { t } from '../../src/ui/locale'
  import { bpm, duration, type Difficulty } from './chart'
  import { connect } from './game'
  import type { State } from './sim'

  let game: ReturnType<typeof connect> | undefined
  let board = $state.raw<State>()
  let phase = $derived(board?.phase ?? 'title')
  let level = $state<Difficulty>('easy')
  let muted = $state(false), volume = $state(.8), offset = $state(0)
  let progress = $state(0), warning = $state('')
  const storage = 'rhythm.offset'
  const difficulty = { easy: t('easy','簡單'), hard: t('hard','困難') }
  const grades: Record<string, string> = { perfect: t('perfect','完美'), good: t('good','不錯'), miss: t('miss','漏接') }

  function initialise(canvas: HTMLCanvasElement) {
    try {
      const saved = Number(localStorage.getItem(storage))
      if (Number.isInteger(saved) && Math.abs(saved) <= 200) offset = saved
    } catch { /* Session only. */ }
    game = connect(canvas, {
      reset: input.reset,
      update: s => { board = s; level = s.difficulty },
      progress: n => progress = n, error: msg => warning = msg, offset: () => offset,
    })
    muted = game.sound?.bank.muted ?? false
    gain()
    return () => game?.dispose()
  }
  function gain() {
    if (game?.sound) game.sound.bank.audio.volume = muted ? 0 : volume
  }
  function toggle() {
    muted = !muted
    game?.sound?.bank.setMuted(muted)
    gain()
  }
  function select(next: Difficulty) {
    level = next
    game?.sound?.preview()
  }
  function start() {
    warning = ''
    void game?.start(level)
  }
  const symbols = ['●', '▲', '■', '◆']
  const input = createInput({ ...bindings, change(action, down) {
    const lane = lanes.findIndex(k => k === action)
    if (lane >= 0) game?.press(lane, down)
    else if (down) {
      if (action === 'pause' || action === 'start' && phase === 'playing')
        phase === 'playing' ? game?.pause() : void game?.resume()
      else if (action === 'next' || action === 'start' || action === 'main') {
        if (phase === 'paused') void game?.resume()
        else if (phase !== 'playing') start()
      } else if (action === 'restart' && phase !== 'title') start()
    }
  } })
  onDestroy(input.dispose)
</script>

<Shell title={t('Rhythm','節奏')} {muted} {toggle}>
  <main>
    <section>
      <small>{t('STEREO','立體聲')}  /  01　 ·　{bpm} BPM　 ·　00:48</small>
      <h2>{t('Sunset Press','夕陽節拍')}<span>.</span></h2>
      {#if phase === 'title'}
        <p>{t('Tap on the rings. Hold the long notes and release when the white circle lands.','音符碰到圓環時按下。長音符要按住，白圈碰到圓環時放開。')}</p>
        <div class="row">
          {#each (['easy','hard'] as const) as choice (choice)}
            <button disabled={!board} aria-pressed={choice === level} onclick={() => select(choice)}>{difficulty[choice]}</button>
          {/each}
        </div>
        <button class="main" disabled={!board} onclick={start}>▶　{t('Play','開始：')} {difficulty[level]}</button>
      {:else if phase === 'loading'}
        <h3>{t('Mixing track','準備音樂')}　{progress}%</h3>
        <progress max="100" value={progress} aria-label={t('Mixing','準備音樂')}></progress>
      {:else if board}
        <div class="score"><b>{String(board.score).padStart(6,'0')}</b><strong>{board.combo}×</strong>{board.accuracy.toFixed(1)}%</div>
        <div class="meter">{t('Life','生命')} <progress max="100" value={board.health} aria-label={t('Health','生命')}></progress> {difficulty[level]}</div>
        <progress class="time" max={duration} value={board.songMs} aria-label={t('Song','歌曲進度')}></progress>
        {#if phase === 'results' || phase === 'failed'}
          <h3>{phase === 'results' ? t('Rank ','評級 ') + board.rank : t('Track failed','挑戰失敗')} · {t('Best','最高連擊')} {board.best}×</h3>
          <p>{board.perfect} {t('perfect','完美')}　{board.good} {t('good','不錯')}　{board.miss} {t('miss','漏接')}</p>
        {/if}
        <div class="row">
          {#if phase === 'playing' || phase === 'paused'}
            <button class="main" onclick={() => phase === 'paused' ? game?.resume() : game?.pause()}>{phase === 'paused' ? t('Resume','繼續') : t('Pause','暫停')}</button>
          {/if}
          <button onclick={start}>{t('Restart','重來')}</button>
          <button onclick={() => game?.title()}>{t('Menu','選單')}</button>
        </div>
      {/if}
      {#if phase === 'title'}
        <label>{t('Offset','節拍校正')}
          <input type="range" min="-200" max="200" bind:value={offset} onchange={() => {
            try { localStorage.setItem(storage, String(offset)) } catch { warning = t('Offset is for this session only.','校正值只在這次有效。') }
          }} />{offset} ms
        </label>
        <small>{t('Positive shifts notes and hits later.','數字越大，音符和判定越晚。')}</small>
      {/if}
      <label>{t('Volume','音量')} <input type="range" min="0" max="1" step=".01" value={volume}
        oninput={e => { volume = e.currentTarget.valueAsNumber; gain() }} />{Math.round(volume*100)}%</label>
      {#if warning}<p role="alert">{warning}</p>{/if}
    </section>
    <article>
      <canvas {@attach canvas => untrack(() => initialise(canvas))} aria-label={t('Four rhythm lanes','四條軌道')}
        {@attach phase === 'playing' ? input.area : undefined}></canvas>
      {#if phase !== 'playing' && phase !== 'title' && phase !== 'loading'}
        <div class="banner">{phase === 'paused' ? t('Paused','暫停') : phase === 'failed' ? t('Try again','再試一次') : t('Track clear','完成')}</div>
      {:else if phase === 'playing' && board?.last && board.songMs - board.lastMs < 320}
        <output>{grades[board.last]}</output>
      {/if}
      <div class="pads">
        {#each lanes as k, i (k)}
          <button disabled={phase !== 'playing'} class={{ lit: board?.lanes[i]?.pressed }}
            {@attach input.touch(k)}
          >{k}<i aria-hidden="true">{symbols[i]}</i></button>
        {/each}
      </div>
    </article>
  </main>
</Shell>

<style>
  :global(body) { margin:auto; width:min(94%,920px); background:#100e1d; color:#fff5d9; font:16px system-ui,sans-serif; font-variant-numeric:tabular-nums }
  main { display:flex; justify-content:space-around; align-items:center; gap:32px; min-height:calc(var(--room) - 4px) }
  section { width:min(100%,370px) }
  article { position:relative; width:min(100%,420px,calc((100dvh - 146px) / 1.35)); flex:none }
  canvas { display:block; width:100%; border-radius:20px 20px 0 0 }
  h2 { font:italic 900 clamp(34px,4.3vw,55px)/1 Arial,sans-serif; letter-spacing:-.065em; margin:12px 0 }
  h3 { margin:12px 0; font-size:22px }
  span,strong { color:#ff775c }
  small { font: bold 13px monospace; color:#bc9aff }
  p { line-height:1.5 }
  .row,.pads,.score,.meter,label { display:flex; gap:8px; align-items:center; justify-content:space-between; margin:12px 0 }
  button { font:bold 17px system-ui; color:inherit; background:#302b46; border:0; border-radius:12px; min-height:48px; cursor:pointer; flex:1; text-transform:capitalize; touch-action:manipulation }
  button[aria-pressed=true] { background:#bc9aff; color:#171329 }
  .main { background:#ffd264; color:#171329; width:100% }
  label { margin:20px 0 4px; font-size:14px }
  input,progress { flex:1; accent-color:#68e6ce; min-width:0 }
  progress { display:block; width:100% }
  .time { height:6px; accent-color:#ffd264 }
  .score { font:bold 24px monospace }
  b { font-size:34px }
  .pads { gap:4px; margin:4px 0 0 }
  .pads i { font:18px Arial,sans-serif; margin-left:3px }
  .pads button { padding:0; white-space:nowrap; background:#ff775c; color:#171329; touch-action:none; user-select:none; font:bold 25px monospace; height:60px }
  .pads button:nth-child(2) { background:#ffd264 }
  .pads button:nth-child(3) { background:#68e6ce }
  .pads button:nth-child(4) { background:#bc9aff }
  .pads button.lit { background:white; transform:translateY(3px) }
  .banner,output { position:absolute; inset:36% 0 auto; text-align:center; color:#171329; background:#fff5d9; padding:10px 0; font:italic 900 32px Arial,sans-serif; text-transform:uppercase; transform:rotate(-4deg); pointer-events:none }
  output { inset:5% 25% auto; font-size:18px; padding:5px }
  @media(max-width:790px) {
    main { flex-direction:column; justify-content:center; gap:12px }
    h2 { margin:4px 0 }
    h3,p,.row,.meter,.score,label { margin:6px 0 }
    p { line-height:1.25; font-size:14px }
    button { min-height:44px }
    article { width:min(100%,calc((var(--room) - 410px) / 1.35)) }
    section:has(.score) h2 { display:none }
    main:has(.score) article { width:min(100%,calc((var(--room) - 344px) / 1.35)) }
    .pads button { height:48px }
  }
  input { height:44px; margin:0 }
  @media(max-width:790px) and (max-height:740px), (orientation:landscape) and (max-height:500px) {
    section > small:first-child, section:has(.score) h2 { display:none }
    h2 { font-size:28px; margin:0 }
    h3,p,.row,.meter,.score,label { margin:4px 0 }
    p { line-height:1.2; font-size:14px }
    h3 { font-size:18px }
    button { min-height:44px }
    main { gap:6px }
    article { width:min(100%,max(188px,calc((var(--room) - 324px)/1.35))) }
    main:has(.score) article { width:min(100%,calc((var(--room) - 240px)/1.35)) }
    main:has(h3) article { width:min(100%,max(188px,calc((var(--room) - 302px)/1.35))) }
  }
  @media(orientation:portrait) and (max-height:680px) {
    label + small { display:none }
    .pads button { height:44px }
  }
  @media(orientation:landscape) and (max-height:500px) {
    main { flex-direction:row; gap:16px }
    label + small { display:none }
    section p { font-size:13px }
    section label { margin:0 }
    h2 { font-size:24px }
    section { width:40% }
    main article,main:has(.score) article,main:has(h3) article {
      display:grid; gap:4px; width:calc(60% - 16px);
      grid-template-columns:1fr 1fr min(calc((var(--room) - 8px)/1.35), 100% - 192px) 1fr 1fr
    }
    canvas,.banner,output { grid-area:1 / 3 }
    canvas { border-radius:16px }
    .pads { display:contents }
    .pads button { height:auto }
    .banner { font-size:22px }
  }
</style>
