<script lang="ts">
  import { onDestroy } from 'svelte'
  import { createInput } from '../../src/input'
  import { bindings, movement, direction, pick } from './controls'
  import { Howler } from 'howler'
  import { audioRunning, canPlay, unlockAudio } from '../../src/core/audio'

  import { createSound, createStage } from '#platform'
  import { testMode } from '../../src/core/lab'
  import { hash } from '../../src/core/hash'
  import { createRunner } from '../../src/core/runner'
  import { createSim, inputs, type Input, type State } from './sim'
  import { levels, type Dir } from './levels'
  import { createView } from './view'
  import { home, pickName, t } from '../../src/ui/locale'

  const names = ['鹽碼頭','鐘樓廣場','月光檔案館']

  let board=$state.raw<State>()
  let paused = $state(false)
  let resume: () => void
  let muted=$state(false), warning=$state(''), slow=$state(false)
  let heading=$state<Dir>()
  const phase=$derived(board?.phase ?? 'title')
  const map=$derived(levels[board?.level ?? 0]!)
  const count=$derived(board?.letters.filter(l=>l.held).length ?? 0)
  let send: (input:Input) => void
  let pause: () => void
  const input = createInput({ ...bindings, change(action, down) {
    if (direction(action)) {
      if (down) heading = direction(action)
      else if (heading === action) heading = undefined
    }
    if (!down || !board) return
    if (paused) {
      if (action === 'start' || action === 'main') resume()
    } else if (phase !== 'playing' && ['main','start','next'].includes(action)) send('next')
    else if (action === 'retry') send('retry')
    else if (phase === 'playing' && action === 'start') pause()
    else if (phase === 'playing' && (action === 'throw' || action === 'main')) send('throw')
  } })
  onDestroy(input.dispose)
  let sound:ReturnType<typeof createSound> | undefined
  function toggle() { muted=!muted; sound?.setMuted(muted) }
  function initialise(canvas:HTMLCanvasElement) {
    const sim=createSim(), narrow=matchMedia('(max-width:700px)')
    const size=()=>narrow.matches?{width:456,height:620}:{width:1100,height:636}
    const stage=createStage(canvas,{...size(),background:0x10182c})
    const audio=createSound({storageKey:'heist.sound',clips:{
      start:[{frequency:345,glide:610,duration:.3,release:.24}],
      alert:[{frequency:230,glide:710,duration:.2,harmonics:[1,.4,.2]}],
      stone:[{frequency:520,glide:90,duration:.14,noise:.45}],
      letter:[{frequency:850,glide:1280,duration:.26,release:.2}],
      lost:[{frequency:250,glide:60,duration:.65,noise:.15}],
      clear:[{frequency:480,glide:960,duration:.6,release:.5,harmonics:[1,.3]}],
    }})
    sound=audio
    muted=audio.muted
    const events:string[]=[]
    let disposed=false, view:ReturnType<typeof createView>|undefined
    const recording = new URLSearchParams(location.search).get('tape') === '1' ? { tape: Array<Input>() } : {}
    const runner=createRunner(sim, {
      ...recording,
      input():Input {
        // Keep a tap made mid-step until the player can take it.
        if(sim.state().player.left) return 'wait'
        const frame = input.sample()
        heading = direction(frame.held.findLast(direction) ?? '')
        return movement(frame, slow)
      },
      events(cues) {
        for(const cue of cues) {
          events.push(cue)
          if(!testMode && canPlay()) audio.play(cue)
          if(['clear','lost','start'].includes(cue)) {input.reset(); slow=false}
        }
      },
      render(alpha) {
        const s=sim.state()
        if(board?.phase===s.phase && s.phase!=='playing' && board.tick===s.tick) return
        board=s
        view?.show(s,alpha)
      },
    })
    send=input=>{ if(lab.ready && !paused) runner.step([input]) }
    const lab={
      ...recording,
      id:'heist',ready:false,events,get phase(){return sim.state().phase},
      hash:()=>hash(sim.state()),state:()=>structuredClone(sim.state()),
      step(batch:readonly unknown[]) {
        if(!lab.ready || !testMode) return
        runner.step(batch.map(v=>{
          const input=inputs.find(i=>i===v)
          if(!input) throw TypeError('Invalid input')
          return input
        }))
      },
    }
    window.__lab=lab
    let running = audioRunning(), hadAudio = running, attempt = 0
    pause = () => {
      runner.stop()
      input.reset()
      paused = true
    }
    function interrupted() {
      const suspended = running && !audioRunning()
      running = audioRunning()
      hadAudio ||= running
      if (document.hidden) attempt++
      if (!testMode && !paused && phase==='playing' && (document.hidden || suspended)) pause()
    }
    resume = async () => {
      if (disposed || document.hidden || !paused) return
      const id = ++attempt
      if (hadAudio && !await unlockAudio(audio.audio)) return
      if (disposed || document.hidden || id !== attempt) return
      input.reset()
      paused = false
      if (!testMode) runner.start()
    }
    document.addEventListener('visibilitychange', interrupted)
    // A turned phone crosses this width, and the camera takes the other shape.
    const turned=()=>{ view?.resize(size()); view?.show(sim.state(),1) }
    narrow.addEventListener('change',turned)
    void Promise.all([stage.app,audio.load()]).then(([app,report])=>{
      if(disposed) return
      if(report.failed.length) warning=t('Sound unavailable','聲音無法使用')
      view=createView(app,sim.world)
      view.resize(size())
      runner.step([])
      running = audioRunning()
      hadAudio ||= running
      Howler.ctx?.addEventListener('statechange', interrupted)
      lab.ready=true
      if(!testMode) runner.start()
    }).catch(err=>{if(!disposed){warning=t('Could not start','無法開始遊戲'); console.error(err)}})
    return ()=>{
      document.removeEventListener('visibilitychange', interrupted)
      narrow.removeEventListener('change',turned)
      Howler.ctx?.removeEventListener('statechange', interrupted)
      disposed=true
      delete window.__lab
      sound=undefined
      view?.dispose()
      runner.dispose()
      audio.dispose()
      stage.dispose()
    }
  }
</script>

<header>
  <a href={home}>‹ &nbsp; {t('Games','遊戲')}</a>
  <strong>✧　{t('LAMPLIGHT','潛行')}　✧</strong>
  <button aria-pressed={muted} onclick={toggle}>{muted?t('Sound off','聲音關'):t('Sound on','聲音開')}</button>
</header>
<main {@attach phase === 'playing' && !paused ? input.area : undefined}>
  <canvas {@attach initialise} aria-label={t('Lamplight harbour','夜晚的港口')}></canvas>
  {#if paused}
    <article><h1>{t('Paused','暫停')}</h1><button onclick={()=>resume()}>{t('Resume','繼續')}</button></article>
  {:else if board && phase==='playing'}
    <section>
      <small>0{board.level+1} / 03</small> {pickName(map.name,board.level,names)}
      <b>✉ {count}/3</b>
      <div class="status">{board.exposure?t('Spotted!','被發現了！'):count===3?t('Find the green gate','前往綠門'):t('Gold · mail　Red · patrol','金色是信　紅色是巡邏')}</div>
      <div class="meter"><div style:width={board.exposure/1.5+'%'}></div></div>
    </section>
    <svg viewBox="-18 -2 38 38" aria-label={t('Harbour map','港口地圖')}>
      <path d="M0 0 18 18 2 34 -16 16Z" fill="#314565" stroke="#7090a3" stroke-width=".3"/>
      <g transform="matrix(1 1 -1 1 0 0)">
        {#each [...map.walls,...map.crates] as p (p)}
          <rect x={p.x-.5} y={p.y-.5} width="1" height="1" fill="#13172c"/>
        {/each}
        <path d="M0 6H18" stroke="#13172c"/>
        {#each map.stairs as x (x)}
          <rect x={x-.5} y="5.5" width="1" height="1" fill="#aac4d5"/>
        {/each}
        <rect x={map.exit.x-.7} y={map.exit.y-.7} width="1.4" height="1.4" fill="#62ffba"/>
        {#each board.letters as l (l.id)}
          {#if !l.held}<circle cx={l.p.x} cy={l.p.y} r=".86" fill="#ffcd58"/>{/if}
        {/each}
        {#each board.guards as g,i (i)}
          <circle cx={g.body.x} cy={g.body.y} r=".58" fill="#ff795c"/>
        {/each}
        <circle cx={board.player.x} cy={board.player.y} r=".88" fill="white" stroke="#14c9c0" stroke-width=".4"/>
      </g>
    </svg>
  {:else}
    <article>
      <small>◆　{phase==='won'?t('THE LAST DELIVERY','最後一封信'):t('THE NIGHT POST','夜間郵差')}　◆</small>
      <h1>{phase==='title'?t('Lamplight','潛行'):phase==='lost'?t('Caught!','被抓到了'):phase==='won'?t('Delivered','全部送達'):pickName(map.name,board?.level ?? 0,names)}</h1>
      <p>{phase==='title'?t('Collect three gold letters, then reach the green gate. Wait for red patrols to pass.','收齊三封金色的信，再走到綠門。等紅色巡邏走過再前進。'):phase==='lost'?t('The wardens caught you in the light. Break their sight behind crates or walls.','你在燈光下被看見了。躲到木箱或牆後面。'):phase==='won'?t('Nine letters delivered. The harbour sleeps again.','九封信都送到了。'):t('Three letters secured. Another district awaits.','三封信到手，前往下一區。')}</p>
      <button disabled={!board} onclick={()=>send('next')}>{!board?t('Loading','載入中'):phase==='title'?t('Start heist','開始'):phase==='lost'?t('Try again','再試一次'):phase==='clear'?t('Next district','下一區'):t('Play again','再玩一次')}　↵</button>
    </article>
  {/if}
</main>
{#if warning}<div role="alert">{warning}</div>{/if}
<footer inert={paused}>
  {#if phase==='playing'}
    <div class="pad" {@attach input.touch(pick, { follow:true })} aria-label={t('Move diagonally','斜向移動')}>
      <span class={{lit:heading==='left'}}>↖</span><span class={{lit:heading==='up'}}>↗</span>
      <span class={{lit:heading==='down'}}>↙</span><span class={{lit:heading==='right'}}>↘</span>
    </div>
    <div class="legend">↑ ↗ &nbsp; → ↘ &nbsp; ↓ ↙ &nbsp; ← ↖<br/>{t('Arrows · WASD · drag · stick','方向鍵、WASD、拖曳或搖桿')}</div>
    <button aria-pressed={slow} onclick={()=>slow=!slow}>{t('Sneak','潛行')} <kbd>Shift</kbd></button>
    <button disabled={!!board?.cooldown} onclick={()=>send('throw')}>{board?.cooldown?Math.ceil(board.cooldown/60)+t(' s',' 秒'):t('Pebble','石子')} <kbd>{t('Space','空白鍵')}</kbd></button>
    <button onclick={()=>send('retry')}>{t('Retry','重來')} <kbd>R</kbd></button>
  {:else}
    <div>{t('Move diagonally with arrows or the stick. Sneak to slow detection. Throw a pebble ahead to lure wardens.','用方向鍵或搖桿斜向移動。潛行比較不容易被發現，丟石子可以引開巡邏。')}</div>
  {/if}
</footer>

<style>
  :global(body){margin:auto;box-sizing:border-box;
    padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    --room:calc(100dvh - 56px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
    width:min(1100px,96vw);background:#090f1d;color:#f4e7ca;font:15px system-ui,sans-serif}
  :global(html:lang(zh) h1){letter-spacing:0}
  header,footer{display:flex;align-items:center;justify-content:space-between;height:56px}
  a,button{display:flex;align-items:center;justify-content:center;min-height:44px;box-sizing:border-box;font:inherit;color:inherit;text-decoration:none}
  button{cursor:pointer;background:#192539;border:1px solid #52617a;border-radius:7px;padding:12px 18px;touch-action:manipulation}
  header button{padding:6px 12px;background:none;border:none}
  strong,small{color:#ffc777;letter-spacing:.22em;font:bold 13px Georgia,serif}
  main{position:relative;overflow:hidden;border-radius:12px;box-shadow:0 0 0 1px #53607a}
  canvas{display:block;width:100%;height:min(calc(var(--room) - 112px),55vw,636px);object-fit:cover}
  article{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;padding:6%;background:linear-gradient(90deg,#081020fa,#0c1526df 29%,transparent 67%)}
  h1{margin:14px 0 2px;font:normal clamp(46px,6vw,82px) Georgia,serif;letter-spacing:-.05em;color:#fff2ce}
  p{max-width:32ch;line-height:1.6;color:#d3dfed;font-size:18px}
  article button{margin-top:12px;background:#ffcb77;color:#291922;font-weight:700;padding:15px 32px;border:none}
  section,svg{position:absolute;top:12px;background:#091127e8;border-radius:10px}
  section{left:12px;padding:12px;font:18px Georgia,serif}
  b{color:#ffcf76;margin-left:15px}
  svg{right:12px;width:144px}
  .meter{height:5px;background:#324763}
  .meter div{height:100%;background:#ff6457}
  .status{margin:7px 0;color:#bbe8df;font:12px system-ui}
  footer{height:112px;justify-content:center;gap:24px;color:#bccadf;line-height:1.6;text-align:center}
  .pad{display:grid;grid-template-columns:1fr 1fr;width:96px;height:96px;place-items:center;background:radial-gradient(#5a7188 22%,#101c31 25%);border-radius:50%;border:1px solid #47576b;touch-action:none;user-select:none;font-size:22px}
  .lit,button[aria-pressed=true]{color:#6fffe3}
  kbd{color:#ffcb77;margin-left:6px}
  button:disabled{opacity:.55}
  button:hover{filter:brightness(1.2)}
  @media(max-width:700px){
    strong{font-size:10px;letter-spacing:.06em}
    canvas{height:min(132vw,calc(var(--room) - 136px))}
    article{justify-content:flex-start;align-items:center;text-align:center;padding:8% 4%;background:linear-gradient(#081020,#081020e8 28%,transparent 68%)}
    p{font-size:15px;margin:8px 0}
    article button{margin-top:6px;padding:12px 28px}
    section{font-size:15px;left:6px;top:6px}
    small{font-size:11px}
    svg{width:100px;right:6px;top:6px}
    footer{gap:8px;font-size:14px;height:136px}
    footer button{padding:14px 8px}
    .legend,kbd{display:none}
  }
  @media(orientation:landscape) and (max-height:540px){
    :global(body){display:grid;grid-template-columns:minmax(0,1fr) 120px;column-gap:12px}
    header{grid-column:1/-1}
    canvas{height:var(--room)}
    footer{height:var(--room);flex-direction:column;gap:6px;font-size:14px}
    footer button{width:100%;padding:6px}
    kbd,.legend{display:none}
    article{padding:4%;align-items:flex-start;text-align:left;justify-content:center;background:linear-gradient(90deg,#081020fa,transparent)}
    h1{font-size:42px;margin:6px 0}
    p{font-size:15px;margin:4px 0}
    article button{padding:10px 20px}
    svg{width:94px}
    section{font-size:15px;padding:8px}
  }
</style>
