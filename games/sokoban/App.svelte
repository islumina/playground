<script lang="ts">
  import { onDestroy } from 'svelte'
  import { createInput } from '../../src/input'
  import { bindings } from './controls'
  import { createSound, createStage } from '#platform'
  import { hash } from '../../src/core/hash'
  import { testMode } from '../../src/core/lab'
  import Shell from '../../src/ui/Shell.svelte'
  import { pickName, t } from '../../src/ui/locale'
  import { progress } from './bridge'
  import { levels } from './levels'
  import { createSim, directions, type Input, type State } from './sim'
  import { createView } from './view'

  const names = ['第一批貨', '轉角', '雙貨位', '折返', '貨梯', '窄道', '交會', '最後一批']
  const actions = ['undo', 'redo', 'restart'] as const
  function isInput(value: unknown): value is Input {
    return Object.values(bindings.keys).some(input => input === value)
  }
  let board = $state.raw<State>()
  let muted = $state(false)
  let waiting = $state(false)
  let warning = $state('')
  let sound: ReturnType<typeof effects> | undefined
  const level = $derived(levels[board?.level ?? 0]!)
  function effects() {
    return createSound({ storageKey: 'sokoban.muted', clips: {
      walk: [{ frequency: 280, glide: 130, duration: .06, gain: .1 }],
      push: [{ frequency: 142, glide: 64, duration: .14, noise: .25 }],
      clear: [{ frequency: 580, glide: 1100, duration: .3, release: .22 }],
      reset: [{ frequency: 400, glide: 200, duration: .12 }],
      start: [{ frequency: 320, glide: 640, duration: .14 }],
    } })
  }
  function toggle() {
    muted = !muted
    sound?.setMuted(muted)
  }
  let send: (input: Input) => void = () => {}
  const input = createInput({ ...bindings, change(action, down) { if (down) send(action) } })
  onDestroy(input.dispose)

  function initialise(canvas: HTMLCanvasElement) {
    const stage = createStage(canvas, { width: 640, height: 560, background: 0x10192a })
    const audio = effects()
    sound = audio
    muted = audio.muted
    const saves = progress()
    let sim: ReturnType<typeof createSim> | undefined
    let view: ReturnType<typeof createView> | undefined
    const events: string[] = []
    let disposed = false, moved = false
    send = input => {
      if (!lab.ready || !sim || !view) return
      sim.step(input)
      const cues = sim.events()
      if (!cues.length) return
      board = sim.state()
      if (board.moves) moved = true
      events.push(...cues)
      for (const cue of cues) {
        audio.play(cue)
        if (cue === 'clear') void saves.save(board.level + 1).then(ok => {
          if (!ok && !disposed) warning = t('Progress could not be saved','進度無法儲存')
        })
      }
      view.show(board)
    }
    const lab = {
      id: 'sokoban', ready: false, events,
      get phase() { return board?.phase ?? 'title' },
      state: () => sim?.state(),
      hash: () => hash(sim?.state() ?? null),
      step(inputs: readonly unknown[]) {
        if (!testMode) return
        for (const input of inputs) {
          if (!isInput(input)) throw TypeError('Invalid input')
          send(input)
        }
      },
    }
    window.__lab = lab
    void Promise.all([stage.app, audio.load()]).then(([app, report]) => {
      if (disposed) return
      if (report.failed.length) warning = t('Sound unavailable: ','聲音無法使用：') + report.failed.map(f => f.name).join(', ')
      view = createView(app, testMode)
      return saves.load((saved, fallback) => {
        waiting = fallback
        if (!view || moved || (lab.ready && (fallback || !saved))) return
        sim?.dispose()
        sim = createSim(saved % levels.length)
        if (saved < levels.length && (saved || lab.ready && board?.phase === 'playing')) {
          sim.step('next')
          sim.events()
        }
        board = sim.state()
        view.show(board)
        lab.ready = true
      })
    }).catch(error => {
      if (!disposed) {
        warning = t('Could not start the game','無法開始遊戲')
        console.error(error)
      }
    })
    return () => {
      disposed = true
      send = () => {}
      delete window.__lab
      saves.dispose()
      view?.dispose()
      sim?.dispose()
      audio.dispose()
      stage.dispose()
    }
  }
</script>

<Shell title={t('Sokoban','倉庫番')} {muted} {toggle}>
  <main {@attach board?.phase === 'playing' ? input.area : undefined}>
    <section aria-live="polite">
      <small>{t('WAREHOUSE','倉庫')} {String((board?.level ?? 0) + 1).padStart(2,'0')} / {levels.length}</small>
      <h2>{board?.phase === 'finished' ? t('All deliveries complete','全部送完了') : board?.phase === 'cleared' ? t('Bay cleared','過關') : pickName(level.name, board?.level ?? 0, names)}</h2>
      <p>{t('Moves','步數')} <b>{board?.moves ?? 0}</b>　{t('Pushes','推箱')} <b>{board?.pushes ?? 0}</b>　{t('Par','目標')} <b>{level.par}</b></p>
    </section>
    <canvas {@attach initialise} aria-label={t('Warehouse board','倉庫地圖')}></canvas>
    <aside>
      {#if board?.phase !== 'playing'}
        <p>{board?.phase === 'title' ? t('Push each crate onto a green target.','把每個木箱推到綠色標記上。') : t('All crates in place.','木箱都就定位了。')}</p>
        <button class="primary" disabled={!board} onclick={() => send('next')}>
          {!board ? t('Loading','載入中') : board.phase === 'title' ? t('Start','開始') : board.phase === 'finished' ? t('Play again','再玩一次') : t('Next level','下一關')} ↵
        </button>
      {:else}
        <div class="pad">
          {#each directions as dir, i (dir)}
            <button aria-label={t(dir, '上右下左'[i]!)} style:grid-area={dir} onclick={() => send(dir)}>{'↑→↓←'[i]}</button>
          {/each}
        </div>
      {/if}
      <div class="tools">
        {#each actions as action, i (action)}
          <button disabled={!board || board.phase === 'title'} onclick={() => send(action)}>{t(action, ['復原','重做','重來'][i]!)} <kbd>{'ZYR'[i]}</kbd></button>
        {/each}
      </div>
      <p class="hint">{t('Swipe, arrows, WASD or D-pad','滑動、方向鍵、WASD 或十字鍵')}</p>
      {#if waiting}<p role="status">{t('Host unavailable. Using local progress.','無法連上網站，進度存在這台裝置。')}</p>{/if}
      {#if warning}<p role="alert">{warning}</p>{/if}
    </aside>
  </main>
</Shell>

<style>
  :global(body) {
    margin:auto; width:min(94%,980px); background:#10192a; color:#fff7e3;
    font:16px system-ui,sans-serif; font-variant-numeric:tabular-nums;
  }
  main { display:grid; grid-template-columns: minmax(0,640px) 300px; gap:24px; align-items:center; min-height:calc(var(--room) - 6px) }
  canvas { grid-area:1/1/3/2; width:100%; max-height:90dvh; object-fit:contain }
  section { align-self:end }
  aside { align-self:start }
  small { color:#63f2cd; font:bold 13px monospace; letter-spacing:2px }
  h2 { font-size:clamp(24px,3vw,34px); margin:6px 0 }
  p { margin:6px 0; color:#b9cbe3 }
  b { color:#fff7e3 }
  button { font:bold 15px system-ui; color:inherit; background:#30435f; border:none; border-radius:12px; min-height:46px; touch-action:manipulation; cursor:pointer; text-transform:capitalize }
  button:active { transform:translateY(2px); background:#536785 }
  button:disabled { opacity:.45 }
  .primary { background:#ffbf46; color:#10192a; width:100%; margin-top:10px; font-size:18px }
  .tools { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; margin-top:16px }
  kbd { color:#a6c0da }
  .hint { font-size:14px; margin-top:14px }
  .pad { display:grid; grid-template-areas:". up ." "left down right"; gap:6px; width:210px; margin:auto }
  .pad button { font-size:26px; height:56px }
  @media(max-width:820px) {
    main { display:flex; flex-direction:column; gap:12px; text-align:center; justify-content:center }
    section,aside { align-self:center; width:min(100%,360px) }
    canvas { width:min(100%,calc((var(--room) - 344px) * 8 / 7)) }
    .hint { display:none }
  }
  [role=status] { font-size:14px }
  @media(orientation:landscape) and (max-height:500px) {
    main { display:grid; grid-template-columns:minmax(0,calc((var(--room) - 6px)*8/7)) 290px;
      justify-content:center; text-align:center; gap:6px 22px }
    canvas { width:100%; max-height:var(--room) }
    section,aside { width:100% }
    section { align-self:end }
    aside { align-self:start }
    h2 { font-size:21px; margin:2px }
    .hint { display:none }
    .tools { margin-top:8px }
    .pad button { height:48px }
  }
</style>
