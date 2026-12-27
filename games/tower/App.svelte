<script lang="ts">
  import { createInput } from '../../src/input'
  import { bindings, nearest } from './controls'
  import { createSound, createStage } from '#platform'
  import { hash } from '../../src/core/hash'
  import { testMode } from '../../src/core/lab'
  import { createRunner } from '../../src/core/runner'
  import Shell from '../../src/ui/Shell.svelte'
  import { pickName, t } from '../../src/ui/locale'
  import { clock } from './clock'
  import { createSim, guns, levels, type Gun, type Input } from './sim'
  import { createView, project } from './view'

  const crowd = new URLSearchParams(location.search).get('crowd') === '1'
  const weapons: Gun[] = ['arrow', 'cannon', 'frost']
  const labels = { title: t('Start','開始'), building: t('Start wave','開始這一波'), wave: t('Wave in progress','敵人進攻中'), cleared: t('Next map','下一關'), defeat: t('Retry','再試一次'), victory: t('Play again','再玩一次') }
  const names = ['松林口', '雙潮灣', '餘燼坡']
  const gunNames = { arrow: t('Arrow','箭塔'), cannon: t('Cannon','砲塔'), frost: t('Frost','冰塔') }
  const reasons: Record<string, string> = {
    'Map unavailable': '現在不能換關', 'Cannot start now': '現在不能開始', 'Map inactive': '這一關還沒開始',
    'Site occupied': '這裡已經有塔', 'Need more gold': '金幣不夠', 'Empty site': '這裡還沒有塔', 'Maximum rank': '已經是最高等級',
  }
  let board = $state.raw<ReturnType<ReturnType<typeof createSim>['status']>>()
  let phase = $derived(board?.phase ?? 'title')
  let level = $derived(levels[board?.map ?? 0]!)
  let playing = $derived(phase === 'building' || phase === 'wave')
  let site = $state(0)
  let tower = $derived(board?.towers[site])
  let muted = $state(false), paused = $state(false), speed = $state(1)
  let warning = $state(''), reason = $state('')
  let sound: ReturnType<typeof effects> | undefined
  function effects() {
    return createSound({
      storageKey: 'tower.muted', clips: {
        bell: [{ frequency: 480, glide: 740, duration: .18, gain: .15 }],
        hit: [{ frequency: 210, glide: 70, noise: .25, duration: .09, gain: .1 }],
        alarm: [{ frequency: 270, glide: 90, duration: .25 }],
      }
    })
  }
  function toggle() {
    muted = !muted
    sound?.setMuted(muted)
  }
  let dispatch: (inputs: readonly unknown[]) => void = () => {}
  function send(input: Input) { dispatch([input]) }
  function select(i: number) {
    site = i
    reason = ''
    dispatch([])
  }
  function advance() {
    if (phase === 'wave') return
    if (phase !== 'building') {
      site = 0
      paused = false
    }
    send(phase === 'building' ? 'start' : phase === 'defeat' || phase === 'victory' ? 'retry' : 'next')
  }
  function initialise(canvas: HTMLCanvasElement) {
    const input = createInput({ ...bindings, change(action,down) {
      if (!down || crowd || !board) return
      if (action === 'mute') toggle()
      else if (action === 'start' && phase === 'wave' || action === 'pause' && playing) paused = !paused
      else if (action === 'wave' || action === 'start' || action === 'main' && !playing) advance()
      else if (!playing) return
      else if (action === 'left' || action === 'right' || action === 'up' || action === 'down')
        select(nearest(level.pads.map(project),site,action))
      else if (action === 'speed') speed = speed === 4 ? 1 : speed * 2
      else if (action === 'upgrade' || action === 'sell') send({ type:action, pad:site })
      else if (action === 'arrow' || action === 'cannon' || action === 'frost') send({ type:'build', pad:site, gun:action })
      else if (action === 'remove') { if (tower) send({ type:'sell', pad:site }) }
      else if (action === 'main' || action === 'heavy' || action === 'ice') {
        if (!tower) send({ type:'build', pad:site, gun:action === 'main' ? 'arrow' : action === 'heavy' ? 'cannon' : 'frost' })
        else if (action === 'main' && tower.rank < 3) send({ type:'upgrade', pad:site })
      } else select(Number(action)-1)
    } })
    const stage = createStage(canvas, { width: 720, height: 600, background: 0x152538 })
    const sim = createSim(crowd)
    const audio = effects()
    sound = audio
    muted = audio.muted
    const events: string[] = [], frames: number[] = []
    let view: ReturnType<typeof createView> | undefined
    let disposed = false, last = 0, dirty = true, alpha = 1
    let snapshot = sim.state()
    function apply(input: unknown) {
      if (input === 'tick' && sim.phase() !== 'wave') return
      const error = sim.step(input)
      if (input !== 'tick') reason = error ?? ''
      else if (sim.phase() !== 'wave') reason = ''
      dirty = true
    }
    const timer = clock(apply)
    function flush(cues: readonly string[]) {
      if (crowd || !cues.length) return
      events.push(...cues)
      if (!testMode) {
        if (cues.includes('leak')) audio.play('alarm')
        else if (cues.includes('kill') || cues.includes('splash')) audio.play('hit')
        else if (!cues[0]!.startsWith('Refused')) audio.play('bell')
      }
    }
    function render(t: number) {
      if (dirty) {
        snapshot = sim.state()
        board = sim.status()
        dirty = false
      }
      view?.draw(snapshot, t, site)
    }
    const runner = createRunner({
      step: timer.update, events: sim.events, dispose: sim.dispose, state: sim.state,
    }, {
      fixed: 1 / 80, input: () => paused || sim.phase() !== 'wave' ? 0 : speed, events: flush,
      render(fraction) {
        if (paused || snapshot.phase !== 'wave' && !dirty) return
        if (crowd) {
          const now = performance.now()
          if (last) frames.push(now - last)
          if (frames.length > 600) frames.shift()
          last = now
        }
        alpha = timer.alpha(fraction, speed)
        render(alpha)
      },
    })
    dispatch = inputs => {
      if (!lab.ready) return
      for (const input of inputs) {
        apply(input)
        flush(sim.events())
      }
      render(testMode ? 1 : alpha)
    }
    const lab = {
      id: 'tower', ready: false, events,
      state: sim.state, hash: () => hash(sim.state()),
      get phase() { return snapshot.phase },
      get frameTimes() {
        const sorted = frames.slice().sort((a, b) => a - b)
        return { count: sorted.length, medianMs: sorted[Math.floor(sorted.length * .5)], p99Ms: sorted[Math.ceil(sorted.length * .99) - 1], alive: view?.alive() }
      },
      step(inputs: readonly unknown[]) { if (testMode) dispatch(inputs) },
    }
    window.__lab = lab
    void Promise.all([stage.app, audio.load()]).then(([app, report]) => {
      if (disposed) return
      if (report.failed.length) warning = t('Sound unavailable','聲音無法使用')
      view = createView(app, crowd)
      render(1)
      lab.ready = true
      if (!testMode) runner.start()
    }).catch(error => {
      if (!disposed) {
        warning = t('Could not start the game','無法開始遊戲')
        console.error(error)
      }
    })
    return () => {
      input.dispose()
      disposed = true
      lab.ready = false
      dispatch = () => {}
      delete window.__lab
      runner.dispose()
      view?.dispose()
      audio.dispose()
      stage.dispose()
    }
  }
</script>

<Shell title={t('Briar Watch','塔防')} {muted} {toggle}>
  <main>
    <section>
      <small>{t('PASS','關卡')} 0{(board?.map ?? 0)+1} / 03　 ·　 {pickName(level.name,board?.map ?? 0,names)}</small>
      <h2>{crowd ? 'Crowd trial' : paused ? t('Paused','暫停') : phase==='title' ? t('Briar Watch','塔防') : phase==='victory' ? t('Victory','勝利') : phase==='defeat' ? t('Defeat','防線失守') : phase==='cleared' ? t('Pass secured','守住了') : (phase==='building' ? t('Prepare ','準備第 ')+((board?.wave ?? 0)+1) : t('Wave ','第 ')+board?.wave)+t(' / 5',' / 5 波')}</h2>
      <div class="stats"><span>♥ {board?.lives ?? 6} {t('lives','生命')}</span><b data-testid="gold">{board?.gold ?? 120} {t('gold','金幣')}</b></div>
    </section>
    <div class="field">
      <canvas {@attach initialise} aria-label={t('The road from the red rift to the gold flag','從紅色裂口到金色旗子的道路')}></canvas>
      {#if playing && !crowd}
        {#each level.pads.map(project) as point,i (i)}
          <button class="site" style:left={point.x/7.2+'%'} style:top={point.y/6+'%'} aria-label={t('Site ','位置 ')+(i+1)}
            aria-pressed={site===i} onclick={()=>select(i)}><span>{i+1}</span></button>
        {/each}
      {/if}
    </div>
    <aside>
      {#if playing && !crowd}
        <p>{t('Site','位置')} {site+1} · {tower ? t(tower.gun,gunNames[tower.gun])+t(' / Rank ',' / 等級 ')+tower.rank : t('Choose a tower','選一座塔')}</p>
        {#if tower}
          <div class="row">
            <button disabled={tower.rank===3} onclick={()=>send({type:'upgrade',pad:site})}>{tower.rank===3 ? t('Max rank','最高等級') : t('Upgrade ','升級 ')+guns[tower.gun].price}</button>
            <button onclick={()=>send({type:'sell',pad:site})}>{t('Sell','賣出')} +{Math.floor(guns[tower.gun].price*tower.rank*.75)}</button>
          </div>
        {:else}
          <div class="row">
            {#each weapons as gun (gun)}
              <button style:color={'#'+guns[gun].colour.toString(16)} onclick={()=>send({type:'build',gun,pad:site})}>{gunNames[gun]} {guns[gun].price}</button>
            {/each}
          </div>
        {/if}
        <p class="hint">{t('Arrow targets first · Cannon splashes','箭塔打最前面的敵人 · 砲塔範圍傷害')}<br/>{t('Frost halves speed for 1.6s. Hits refresh only.','冰塔減速一半 1.6 秒，再打中只重新計時。')}</p>
        <div class="row">
          {#each [1,2,4] as rate (rate)}
            <button aria-pressed={speed===rate} onclick={()=>speed=rate}>{rate}×</button>
          {/each}
          <button onclick={()=>paused=!paused}>{paused ? t('Resume','繼續'):t('Pause','暫停')}</button>
        </div>
      {:else}
        <p>{crowd ? '2,000 creeps · 500 shots' : phase==='title' ? t('Guard the gold flag. Hold three forest passes against five waves each.','守住金色旗子。共三關，每關五波敵人。') : phase==='defeat' ? t('The rift broke through. Try a cannon near a bend.','敵人突破了。試著在轉彎處放砲塔。') : phase==='victory' ? t('All three passes stand. The forest is safe.','三關都守住了，森林安全了。') : t('The watch moves on. New pass, fresh treasury.','前往下一關，金幣重新計算。')}</p>
      {/if}
      {#if !crowd}
        <button class="primary" disabled={!board || phase==='wave'} onclick={advance}>{board ? labels[phase] : t('Loading','載入中')}</button>
      {/if}
      <p role="status">{reason && t(reason, reasons[reason] ?? reason)}</p>
      {#if warning}<p role="alert">{warning}</p>{/if}
      {#if playing && !crowd}<footer>{t('1–6 / D-pad site · A C F / Ⓐ Ⓧ Ⓨ build · U / Ⓐ upgrade · S / Ⓑ sell · W wave · X / RB speed · Space pause · Start wave/pause','1–6 / 十字鍵選址 · A C F / Ⓐ Ⓧ Ⓨ 蓋塔 · U / Ⓐ 升級 · S / Ⓑ 賣出 · W 下一波 · X / RB 速度 · 空白鍵暫停 · Start 開始或暫停')}</footer>{/if}
    </aside>
  </main>
</Shell>

<style>
  :global(body) {
    --gold:#ffd367; --paper:#fff2cd; --ink:#101f29;
    background:radial-gradient(ellipse at 25% 35%,#203e40,var(--ink) 70%); color:var(--paper);
    margin:auto; width:min(94%,1080px); font:16px system-ui,sans-serif; font-variant-numeric:tabular-nums;
  }
  main { display:grid; grid-template-columns:minmax(0,720px) 320px; gap:18px 32px; min-height:calc(var(--room) - 4px); align-items:center }
  .field { grid-area:1/1/3/2; position:relative; border-radius:24px; overflow:hidden; box-shadow:0 10px 0 #09171f,0 0 0 3px #456265 }
  canvas { display:block; width:100%; height:auto; aspect-ratio:6/5 }
  section { align-self:end }
  aside { align-self:start }
  small { color:#a0dfba; font:bold 14px monospace; letter-spacing:1.5px }
  h2 { margin:5px 0 10px; font:bold clamp(32px,4vw,48px)/1.1 Georgia,serif }
  .stats,.row { display:flex; gap:6px; justify-content:space-between }
  .stats { font-size:20px; color:#ff9691 }
  b,[role=status] { color:var(--gold) }
  button { flex:1; color:inherit; font:bold 15px system-ui; min-height:46px; background:#294453; border:0; border-radius:10px; cursor:pointer; touch-action:manipulation }
  .row button[aria-pressed=true] { background:#346856; box-shadow:inset 0 0 0 2px #a0dfba }
  .site { position:absolute; transform:translate(-50%,-50%); width:max(44px,11%); aspect-ratio:1; min-height:44px; background:transparent; padding:0 }
  .site span { position:absolute; top:0; left:0; background:var(--ink); border-radius:50%; width:19px; line-height:19px; font-size:13px }
  .site[aria-pressed=true] span { color:var(--ink); background:var(--gold) }
  .primary { width:100%; background:var(--gold); color:var(--ink); margin-top:12px; font-size:18px }
  button:disabled { opacity:.55; cursor:default }
  p { margin:8px 0; line-height:1.4 }
  .hint,footer { font-size:14px; color:#b4d3cc }
  @media(max-width:820px) {
    main { display:flex; flex-direction:column; gap:14px; text-align:center }
    .field,section,aside { width:min(100%,460px); align-self:center }
    footer { display:none }
    h2 { margin:3px 0 }
  }
  @media(max-width:380px) {
    .site:first-of-type { margin-left:-3px }
  }
  @media(max-height:740px) {
    .hint,footer { display:none }
    main { gap:8px 24px }
    h2 { font-size:24px; margin:2px }
    p { margin:4px 0; font-size:14px }
    .stats { font-size:17px }
    .primary,.row { margin-top:6px }
    .field { width:min(100%,calc((var(--room) - 296px)*1.2)) }
  }
  @media(orientation:landscape) and (max-height:500px) {
    main { display:grid; grid-template-columns:minmax(0,calc((var(--room) - 16px)*1.2)) 316px;
      justify-content:center; text-align:center }
    .field,section,aside { width:100% }
    section { align-self:end }
    aside { align-self:start }
    small { font-size:12px }
  }
</style>
