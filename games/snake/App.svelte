<script lang="ts">
  import { onDestroy } from 'svelte'
  import { Howler } from 'howler'
  import { createSound, createStage } from '#platform'
  import { audioRunning, canPlay, unlockAudio } from '../../src/core/audio'
  import { hash } from '../../src/core/hash'
  import { testMode } from '../../src/core/lab'
  import { createRunner } from '../../src/core/runner'
  import { createInput } from '../../src/input'
  import Shell from '../../src/ui/Shell.svelte'
  import { t } from '../../src/ui/locale'
  import { bindings, swipe } from './controls'
  import { isPlace, places } from './places'
  import { best, read, save } from './records'
  import { createSim, directions, second, valid, type Action, type Input, type State } from './sim'
  import { createView } from './view'

  const names = { meadow:t('Meadow','草地'), city:t('City','城市'), space:t('Space','太空') }
  const query = new URLSearchParams(location.search), asked = query.get('seed')
  const fixed = asked && /^\d{1,10}$/.test(asked) ? Number(asked) >>> 0 : undefined
  let board = $state.raw<State>()
  let rows = $state.raw(read())
  let paused = $state(false), muted = $state(false), warning = $state('')
  let dialog:HTMLDialogElement
  let pause:() => void, resume:() => void
  let send:(action:Action) => void = () => {}
  const playing = $derived(board?.phase === 'playing')
  const pending:Action[] = []
  function press(action:Action | 'pause') {
    if (!board) return
    if (dialog.open) {
      if (action === 'pause') dialog.close()
      return
    }
    if (paused) {
      if (action === 'pause' || action === 'start') resume()
    } else if (!playing) {
      if (action === 'start') send('start')
    } else if (action === 'pause') pause()
    else if (action !== 'start') pending.push(action)
  }
  const input = createInput({ ...bindings, change(action,down) { if (down) press(action) } })
  const stroke = swipe(press)
  onDestroy(input.dispose)

  function tone(frequency:number,glide:number) {
    return [{ frequency, glide, duration:.24, gain:.17, attack:.04, release:.18 }]
  }
  function effects() {
    return createSound({ storageKey:'snake.muted', clips:{
      start:tone(250,370), food:tone(395,525), gold:tone(485,710), item:tone(310,590),
      end:tone(240,120), full:tone(420,760),
    } })
  }
  let sound:ReturnType<typeof effects> | undefined
  function toggle() {
    muted = !muted
    sound?.setMuted(muted)
  }
  function initialise(canvas:HTMLCanvasElement) {
    const stage = createStage(canvas,{ width:640,height:640,background:0xc7d8a0 })
    const audio = effects()
    sound = audio
    muted = audio.muted
    let view:ReturnType<typeof createView> | undefined
    let disposed = false, running = audioRunning(), hadAudio = running, attempt = 0
    const events:string[] = []
    const recording = query.get('tape') === '1' ? { tape:Array<Input>() } : {}
    function game() {
      const sim = createSim(fixed ?? crypto.getRandomValues(new Uint32Array(1))[0]!)
      const runner = createRunner(sim,{
        ...recording,
        input:() => pending.splice(0),
        events(cues) {
          for (const cue of cues) {
            events.push(cue)
            const end = cue === 'wall' || cue === 'rock' || cue === 'self'
            if (!testMode && canPlay()) audio.play(end ? 'end' : cue)
            if (end || cue === 'full') {
              const { place,score } = sim.state()
              if (score) rows = save(rows,place,score)
            }
            if (end || cue === 'full' || cue === 'start') {
              input.reset()
              stroke.end()
              pending.length = 0
            }
          }
        },
        render(alpha) {
          board = sim.state()
          if (board.phase === 'over') runner.stop()
          view?.show(board,testMode ? 1 : alpha)
        },
      })
      return { sim,runner }
    }
    let { sim,runner } = game()
    function advance(frame:Input) {
      const before = sim.state()
      if (fixed === undefined && before.phase === 'over' && frame.some(a => a === 'start' || isPlace(a) && a !== before.place)) {
        runner.dispose()
        recording.tape?.splice(0)
        const next = game()
        sim = next.sim
        runner = next.runner
        frame = [before.place,...frame]
        events.length = 0
      }
      runner.step([frame])
      if (!testMode && before.phase !== 'playing' && playing) runner.start()
    }
    send = action => { if (lab.ready && !paused) advance([action]) }
    const lab = {
      ...recording, id:'snake', ready:false, events,
      get phase() { return sim.state().phase },
      state:() => sim.state(), hash:() => hash(sim.state()),
      step(batch:readonly unknown[]) {
        if (!lab.ready || !testMode || paused) return
        if (!Array.isArray(batch)) throw TypeError('Invalid batch')
        const frames = Array.from(batch,frame => {
          if (!valid(frame)) throw TypeError('Invalid input')
          return [...frame]
        })
        if (frames.length && pending.length) frames[0]!.unshift(...pending.splice(0))
        if (fixed !== undefined) runner.step(frames)
        else for (const frame of frames) advance(frame)
      },
    }
    window.__lab = lab
    pause = () => {
      runner.stop()
      input.reset()
      stroke.end()
      paused = true
    }
    function interrupted() {
      const suspended = running && !audioRunning()
      running = audioRunning()
      hadAudio ||= running
      if (document.hidden) attempt++
      if (!paused && playing && (document.hidden || suspended)) pause()
    }
    resume = async () => {
      if (disposed || document.hidden || !paused) return
      const id = ++attempt
      // Without sound the game still goes on.
      if (hadAudio) await unlockAudio(audio.audio)
      if (disposed || document.hidden || id !== attempt) return
      input.reset()
      paused = false
      if (!testMode) runner.start()
    }
    document.addEventListener('visibilitychange',interrupted)
    void Promise.all([stage.app,audio.load()]).then(([app,report]) => {
      if (disposed) return
      if (report.failed.length) warning = t('Sound unavailable','聲音無法使用')
      view = createView(app,canvas)
      runner.step([])
      lab.ready = true
      Howler.ctx?.addEventListener('statechange',interrupted)
      interrupted()
    }).catch(error => {
      if (disposed) return
      warning = t('Could not start','無法開始遊戲')
      console.error(error)
    })
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange',interrupted)
      Howler.ctx?.removeEventListener('statechange',interrupted)
      delete window.__lab
      runner.dispose()
      view?.dispose()
      audio.dispose()
      stage.dispose()
    }
  }
</script>

<svelte:window onpointerdown={e => {
  if (!playing || paused || !(e.target instanceof Element) || e.target.closest('button,a,header,dialog')) return
  if (e.clientY < (document.querySelector('header')?.getBoundingClientRect().bottom ?? 0)) return
  stroke.down(e)
}}
  onpointermove={stroke.move} onpointerup={stroke.end} onpointercancel={stroke.end} onlostpointercapture={stroke.end}/>

<Shell title={t('Snake','貪食蛇')} {muted} {toggle}>
  <main class={{ playing }}>
    <canvas {@attach initialise} aria-label={t('Board','盤面')}></canvas>
    <aside>
      {#if playing && board}
        <section>
          <b>{t('Score','分數')} {board.score}</b>
          <span>{t('Lv','等級')} {board.level}</span>
          {#each ['magnet','skull'] as const as effect (effect)}
            {#if board[effect]}
              <span aria-label={effect === 'magnet' ? t('Magnet','磁鐵') : t('Skull','骷髏')}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  {#if effect === 'magnet'}
                    <path d="M5 3v11a7 7 0 0 0 14 0V3" stroke="currentColor" stroke-width="5" fill="none"/>
                  {:else}
                    <path fill="currentColor" fill-rule="evenodd" d="M6 22v-5a9 9 0 1 1 12 0v5ZM5 10a3 3 0 1 0 6 0a3 3 0 1 0-6 0M13 10a3 3 0 1 0 6 0a3 3 0 1 0-6 0"/>
                  {/if}
                </svg>{Math.ceil(board[effect]/second)}
              </span>
            {/if}
          {/each}
          <button onclick={() => paused ? resume() : pause()}>{paused ? t('Resume','繼續') : t('Pause','暫停')}</button>
        </section>
        <p class="hint">{board.waiting && !paused ? t('Swipe or press an arrow','滑動或按方向鍵') : ''}</p>
        <div class="pad" inert={paused}>
          {#each directions as dir,i (dir)}
            <button style:grid-area={dir} aria-label={t(dir,'上右下左'[i]!)} {@attach input.touch(dir)}
              onclick={e => { if (!e.detail) press(dir) }}>{'↑→↓←'[i]}</button>
          {/each}
        </div>
      {:else}
        {#if board?.phase === 'over'}
          <h2>{board.reason === 'full' ? t('Board full!','填滿了！') : t('Game over','遊戲結束')}</h2>
          <p>{t('Score','分數')} <b>{board.score}</b>　{t('Best','最佳')} {best(rows,board.place)}</p>
        {/if}
        <nav>
          {#each places as place (place)}
            <button aria-pressed={board?.place === place} onclick={() => send(place)}>
              {names[place]} <small>{t('Best','最佳')} {best(rows,place)}</small>
            </button>
          {/each}
        </nav>
        <div class="actions">
          <button class="primary" disabled={!board} onclick={() => send('start')}>
            {board?.phase === 'over' ? t('Start again','再玩一次') : t('Start','開始')}
          </button>
          <button onclick={() => dialog.showModal()}>{t('Records','紀錄')}</button>
        </div>
      {/if}
      {#if warning}<p role="alert">{warning}</p>{/if}
    </aside>
  </main>
  <dialog {@attach node => { dialog = node }} aria-label={t('Records','紀錄')}>
    <h2>{t('Records','紀錄')}</h2>
    {#each rows as row,i (i)}
      <p><time>{row.date.slice(0,10)}</time> {names[row.place]} <b>{row.score}</b></p>
    {:else}
      <p>{t('No records yet','尚無紀錄')}</p>
    {/each}
    <button onclick={() => dialog.close()}>{t('Close','關閉')}</button>
  </dialog>
</Shell>

<style>
  :global(html:has(main.playing)),:global(body:has(main.playing)) {
    overflow:hidden; overscroll-behavior:none; touch-action:none; user-select:none; -webkit-user-select:none; -webkit-touch-callout:none
  }
  :global(body) {
    margin:auto; width:min(94%,980px); background:#f6f3e9; color:#233e34;
    font:16px system-ui,sans-serif; font-variant-numeric:tabular-nums
  }
  main { display:grid; grid-template-columns:minmax(0,min(640px,var(--room) - 12px)) 300px; gap:24px;
    justify-content:center; align-items:center; min-height:calc(var(--room) - 6px) }
  canvas { display:block; width:100%; aspect-ratio:1; height:auto; touch-action:none }
  aside,nav { display:grid; gap:8px }
  h2,p { margin:2px 0 }
  button { cursor:pointer; font:inherit; color:inherit; border:1px solid #a3ac9b; background:#fffdf5;
    min-height:46px; padding:6px 12px; border-radius:9px; touch-action:manipulation }
  button:active,button[aria-pressed=true] { background:#d8e4cd; border-color:#356448 }
  nav button,section,dialog p { display:flex; align-items:center; justify-content:space-between }
  .actions { display:grid; grid-template-columns:2fr 1fr; gap:8px }
  .primary { background:#295941; color:white; font-weight:700 }
  section { gap:4px; font-size:15px }
  span { display:flex; align-items:center; gap:2px }
  svg { width:18px }
  .hint { min-height:1.4em; text-align:center }
  .pad { display:grid; grid-template-areas:". up ." "left down right"; gap:6px; width:216px; margin:6px auto }
  .pad button { font-size:26px; height:56px; user-select:none }
  dialog { background:#f6f3e9; color:inherit; border:none; border-radius:12px; width:min(80%,300px) }
  dialog p { margin:12px 0 }
  dialog button { width:100% }
  @media(max-width:820px) and (orientation:portrait) {
    main { display:flex; flex-direction:column; gap:12px }
    canvas { width:min(100%,calc(var(--room) - 228px)) }
    main:has(h2) canvas { width:min(100%,calc(var(--room) - 310px)) }
    aside { width:min(100%,380px) }
  }
  @media(orientation:landscape) and (max-height:540px) {
    main { grid-template-columns:minmax(0,calc(var(--room) - 8px)) 282px; gap:14px }
    aside,nav { gap:5px }
    h2 { font-size:20px }
  }
</style>
