<script lang="ts">
  import { onDestroy } from 'svelte'
  import { createInput } from '../../src/input'
  import { bindings, controls, movement } from './controls'
  import { Howler } from 'howler'
  import { audioRunning, canPlay, unlockAudio } from '../../src/core/audio'

  import { createSound, createStage } from '#platform'
  import { hash } from '../../src/core/hash'
  import { testMode } from '../../src/core/lab'
  import { createRunner } from '../../src/core/runner'
  import Shell from '../../src/ui/Shell.svelte'
  import { pickName, t } from '../../src/ui/locale'
  import { session } from './ghost'
  import { levels } from './levels'
  import { gas, type State } from './sim'
  import { createView } from './view'

  const names = ['珊瑚灣','松嶺','餘燼峰']
  const labels = [t('Left','左'),t('Right','右'),t('Brake','煞車'),t('Gas','油門')]
  let paused = $state(false)
  let resume: () => void
  let keys = $state(0), muted = $state(false), warning = $state('')
  let board = $state.raw<State>(), best = $state(0)
  let phase = $derived(board?.phase ?? 'title')
  let stage = $derived(board?.stage ?? 0)
  let level = $derived(levels[stage]!)
  let car = $derived(board?.cars[0])
  let active = $derived(phase==='countdown' || phase==='racing')
  let title = $derived(phase==='won'?t('Champion','冠軍'):phase==='cleared'?t('Qualified','晉級'):phase==='lost'?t('Missed cut','未晉級'):t('Cinder Coast','賽車'))
  let audio: ReturnType<typeof sounds> | undefined
  function sounds() {
    return createSound({storageKey:'racer.muted',clips:{
      engine:[{frequency:72,harmonics:[1,.47,.4,.2,.15,.1],gain:.11,duration:1,attack:0,release:0}],
      count:[{frequency:490,duration:.12}],
      go:[{frequency:960,duration:.26}],
      crash:[{frequency:160,glide:32,duration:.39,noise:.85}],
      finish:[{frequency:490,glide:1130,duration:.5}],
      lose:[{frequency:315,glide:90,duration:.52}],
    }})
  }
  function toggle() { muted = !muted; audio?.setMuted(muted) }
  let start: () => void
  let pause: () => void
  const input = createInput({ ...bindings, change(action, down) {
    if (!down || !board) return
    if (paused) {
      if (action === 'start' || action === 'main') resume()
    } else if (!active && ['main','start','next'].includes(action)) start()
    else if (active && action === 'start') pause()
  } })
  onDestroy(input.dispose)
  function initialise(canvas: HTMLCanvasElement) {
    const stage = createStage(canvas,{width:960,height:600,background:0x231733})
    const sim = session(), sound = sounds()
    audio = sound
    muted = sound.muted
    let disposed = false, dirty = true, voice: number | undefined
    let current = sim.state(), old = current, ghost = sim.ghost(), previousGhost = ghost
    let view: ReturnType<typeof createView> | undefined
    const events: ReturnType<typeof sim.events> = []
    function advance(input: unknown) {
      const before = sim.phase()
      if (input!=='start' && before!=='racing' && before!=='countdown') return
      sim.step(input)
      old = current
      previousGhost = ghost
      current = sim.state()
      ghost = sim.ghost()
      if (input==='start') { old=current; previousGhost=ghost }
      dirty = true
    }
    const runner = createRunner({ ...sim,step:advance },{
      input:()=> keys = movement(input.sample()),
      events(cues) {
        events.push(...cues)
        if (testMode || !canPlay()) return
        if (voice === undefined && (current.phase === 'countdown' || current.phase === 'racing'))
          voice = sound.play('engine',{loop:true,rate:.65})
        for (const {type} of cues) {
          if (type==='pass' || type==='win' || type==='lose') {
            sound.sound('engine')?.stop(voice)
            voice = undefined
          }
          sound.play(type==='pass'||type==='win'?'finish':type)
        }
      },
      render(alpha) {
        if (!dirty && current.phase!=='racing') return
        dirty = false
        board = current
        best = sim.bestTicks(current.stage)
        if (voice!==undefined) sound.sound('engine')?.nativeHowl.rate(.65+current.cars[0]!.speed/32,voice)
        lab.strips = view?.draw(current,old,ghost,previousGhost,alpha) ?? 0
      },
    })
    start = () => { if (lab.ready && !paused) runner.step(['start']) }
    const lab = {
      id:'racer',ready:false,events,strips:0,
      state:sim.state,hash:()=>hash(sim.state()),get phase(){return current.phase},
      step(inputs: readonly unknown[]) { if (lab.ready && testMode) runner.step(inputs) },
    }
    window.__lab = lab
    let running = audioRunning(), hadAudio = running, attempt = 0
    pause = () => {
      runner.stop()
      keys = 0
      input.reset()
      if (voice !== undefined) sound.sound('engine')?.nativeHowl.pause(voice)
      paused = true
    }
    function interrupted() {
      const suspended = running && !audioRunning()
      running = audioRunning()
      hadAudio ||= running
      if (document.hidden) attempt++
      if (!testMode && !paused && active && (document.hidden || suspended)) pause()
    }
    resume = async () => {
      if (disposed || document.hidden || !paused) return
      const id = ++attempt
      if (hadAudio && !await unlockAudio(sound.audio)) return
      if (disposed || document.hidden || id !== attempt) return
      input.reset()
      if (voice !== undefined) sound.sound('engine')?.nativeHowl.play(voice)
      paused = false
      if (!testMode) runner.start()
    }
    document.addEventListener('visibilitychange', interrupted)
    void Promise.all([stage.app,sound.load()]).then(([app,report])=>{
      if (disposed) return
      if (report.failed.length) warning=t('Sound unavailable','聲音無法使用')
      view=createView(app)
      runner.step([])
      running = audioRunning()
      hadAudio ||= running
      Howler.ctx?.addEventListener('statechange', interrupted)
      lab.ready=true
      if (!testMode) runner.start()
    }).catch(error=>{ if (!disposed) { warning=t('Could not start race','無法開始比賽'); console.error(error) } })
    return ()=>{
      document.removeEventListener('visibilitychange', interrupted)
      Howler.ctx?.removeEventListener('statechange', interrupted)
      disposed=true
      lab.ready=false
      delete window.__lab
      runner.dispose()
      view?.dispose()
      sound.dispose()
      stage.dispose()
    }
  }
</script>

<Shell title={t('Cinder Coast','賽車')} {muted} {toggle}>
  <main>
    <section>
      <div><small>{t('STAGE','賽段')} 0{stage+1} / 03</small>{pickName(level.name,stage,names)}</div>
      <div><small>{t('PLACE · TOP','名次 · 前')} {level.goal}</small>{board?.rank ?? 4} / 4</div>
      <div><small>KM/H</small>{Math.round((car?.speed ?? 0)*3.6)}</div>
      <div><small>{active?t('TIME LEFT','剩餘'):t('TIME','時間')}</small>{((active?2400-(board?.tick ?? 0):board?.tick ?? 0)/60).toFixed(2)}</div>
    </section>
    <div class="screen" {@attach active && !paused ? input.area : undefined}>
      <canvas {@attach initialise} aria-label={t('Race along the coast, through the forest and up the volcano','沿海岸、穿森林、衝上火山')}></canvas>
      <div class="progress" style:width={Math.min(100,(car?.z ?? 0)/60/level.length*100)+'%'}></div>
      {#if paused}
        <article><h2>{t('Paused','暫停')}</h2><button onclick={()=>resume()}>{t('Resume','繼續')}</button></article>
      {:else if !active}
        <article>
          <small>◆　{t('SUNSET RALLY','夕陽拉力賽')}　◆</small>
          <h2>{title}</h2>
          <p>{phase==='title'?t('Hold Gas + steer · Finish in the top 3','按住油門並轉向 · 跑進前 3 名'):phase==='won'?t('All three stages conquered','三段賽道全部完成'):phase==='cleared'?t('Next up · ','下一段 · ')+pickName(levels[stage+1]!.name,stage+1,names):t(`Finish top ${level.goal} within 40 seconds`,`40 秒內跑進前 ${level.goal} 名`)}</p>
          <button disabled={!board} onclick={()=>start()}>{!board?t('Loading','載入中'):phase==='lost'?t('Retry','再試一次'):phase==='cleared'?t('Next stage','下一段'):phase==='won'?t('Race again','再跑一次'):t('Start race','開始比賽')}　▶</button>
        </article>
      {:else if board}
        <strong>{phase==='countdown'?Math.ceil(board.countdown/60):board.stun>38?t('CRASH!','撞車！'):Math.abs(car?.x ?? 0)>1000?t('OFF ROAD','偏離賽道'):!car?.speed && !(keys & gas)?t('Hold Gas','按住油門'):board.tick<45?t('GO!','出發！'):''}</strong>
        {#if best}<small class="best">{t('GHOST','最佳')}　{(best/60).toFixed(2)}s</small>{/if}
      {/if}
    </div>
    <nav inert={paused}>
      {#each controls as c,i (c.bit)}
        <button aria-label={labels[i]} class={{down:keys & c.bit}}
          {@attach input.touch(c.action, { follow:c.action === 'left' || c.action === 'right' })}>{c.symbol} {labels[i]}</button>
      {/each}
    </nav>
    <footer>{t('↑ / RT gas · ↓ / LT brake · ← →, stick or drag to steer · Enter / A start','↑ / RT 加速 · ↓ / LT 煞車 · ← →、搖桿或拖曳轉向 · Enter / A 開始')}</footer>
    {#if warning}<p role="alert">{warning}</p>{/if}
  </main>
</Shell>

<style>
  :global(body) { margin:auto; width:min(96%,max(600px,calc((100dvh - 233px)*1.6)),960px); background:radial-gradient(ellipse at 50% 25%,#3b214e,#110e24 78%); color:#fff4d6; font:15px Arial,sans-serif; min-height:100dvh }
  main { margin:0 auto; font-variant-numeric:tabular-nums }
  section,nav { display:flex; gap:8px; justify-content:space-between }
  section { padding:10px 3%; background:#251d40; border-radius:16px 16px 0 0; font:bold italic clamp(16px,2vw,24px) Arial }
  small { display:block; color:#67ecdc; font:bold 12px monospace; letter-spacing:1px; margin-bottom:4px }
  .screen { position:relative; overflow:hidden; border-radius:0 0 16px 16px; isolation:isolate }
  canvas { display:block; width:100%; aspect-ratio:8/5 }
  .progress { position:absolute; top:0; height:5px; background:#63ffe7 }
  article,strong { position:absolute; inset:0; text-align:center; padding-top:4%; background:linear-gradient(#200e4199,transparent 73%) }
  article small { color:white; letter-spacing:4px; text-shadow:0 1px 3px #511240 }
  h2,strong { font:italic 1000 clamp(38px,7vw,88px)/1 Arial,sans-serif; letter-spacing:-.055em; text-transform:uppercase; margin:0; text-shadow:0 4px #fe3658,0 8px #401845,0 10px 16px #52143c }
  p { background:#1e1238dc; padding:6px 15px; border-radius:16px; width:fit-content; margin:16px auto }
  strong:empty { display:none }
  .best { position:absolute; bottom:12px; left:12px; background:#221735; padding:6px }
  nav { margin:12px 0 }
  button { font:bold 17px Arial; color:inherit; background:#30264a; border:1px solid #5a486e; border-bottom-width:4px; border-radius:12px; padding:14px; cursor:pointer; flex:1; user-select:none; touch-action:none }
  article button,nav button:last-child { color:#211433; background:#ffcf52; border-color:#da7542 }
  article button { padding:13px 34px; text-transform:uppercase; font-style:italic }
  nav button:nth-child(3) { margin-left:8%; color:#ffa395 }
  button.down,button:active { background:#67ecdc!important; color:#1e1433!important; transform:translateY(2px) }
  footer { text-align:center; color:#c6b9dc; font-size:14px }
  @media(max-width:700px) {
    :global(body) { width:96% }
    canvas { aspect-ratio:1; object-fit:cover }
    article,strong { padding-top:14% }
    section { padding:14px 6px }
    small { font-size:10px; letter-spacing:0 }
    nav { gap:5px; margin:18px 0 }
    nav button { font-size:15px; padding:24px 0 }
    nav button:nth-child(3) { margin-left:2% }
    footer { font-size:12px }
  }
  @media(orientation:landscape) and (max-height:540px) {
    :global(body) { width:96% }
    main { display:grid; grid-template-columns:1fr min(62vw,calc((var(--room) - 50px)*1.6)) 1fr; gap:0 10px }
    section,.screen { grid-column:2 }
    /* The canvas leaves exactly this much, whatever the height of the font. */
    section { height:50px; box-sizing:border-box; padding:5px 12px; font-size:16px; line-height:1.15 }
    small { font-size:10px; line-height:14px }
    canvas { aspect-ratio:8/5 }
    nav { display:contents }
    nav button { grid-row:1/3; height:42%; align-self:start; padding:4px }
    nav button:nth-child(-n+2) { grid-column:1 }
    nav button:nth-child(n+3) { grid-column:3; margin:0 }
    nav button:nth-child(even) { align-self:end }
    article,strong { padding-top:4% }
    h2,strong { font-size:38px }
    article button { margin-top:8px }
    p { margin:8px auto }
    footer { display:none }
  }
</style>
