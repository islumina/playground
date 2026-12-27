<script lang="ts">
  import { createInput } from '../../src/input'
  import { bindings } from './controls'
  import { createSound, createStage } from '#platform'
  import { hash } from '../../src/core/hash'
  import { testMode } from '../../src/core/lab'
  import { createRunner } from '../../src/core/runner'
  import Shell from '../../src/ui/Shell.svelte'
  import { pickName, t } from '../../src/ui/locale'
  import { actions, advanceClock, createSim, valid, limit, type Frame, type Input } from './sim'
  import { levels } from './levels'
  import { width, height, pick } from './geometry'
  import { createView } from './view'

  const crowd = new URLSearchParams(location.search).get('crowd') === '1'
  const names = ['松木碼頭','餘燼階','分岔海峽','雙港']
  const hints = ['順著原木的箭頭，把輸送帶、鋸台、輸送帶排成一直線，通到旗子。',
    '用窯把黏土燒成磚。在低處放升降機，朝向高一層的地面，再把輸送帶轉向旗子。',
    '起重機可以跨過一格水面，兩邊高低都行。到對岸再把原木鋸開。',
    '兩條路線都要供貨。北邊先跨過缺口再升高，南邊的路線往下轉到它自己的旗子。']
  const toolNames = [t('Belt','輸送帶'),t('Saw','鋸台'),t('Kiln','窯'),t('Lift','升降機'),t('Crane','起重機'),t('Rotate','旋轉'),t('Remove','移除')]
  const descriptions = [t('Moves goods along the arrow.','順著箭頭運送貨物。'), t('Cuts logs into planks.','把原木鋸成木板。'), t('Fires clay into bricks.','把黏土燒成磚。'),
    t('Sends goods one tier higher.','把貨物送高一層。'), t('Spans one water tile.','跨過一格水面。'), t('Turns a machine clockwise.','順時針轉動機器。'), t('Clears a machine and its cargo.','移除機器和上面的貨物。')]
  let frame = $state.raw<Frame>()
  let tool = $state(0), focus = $state(-1), speed = $state(1), muted = $state(false)
  let saved = $state(false)
  let message = $state(''), warning = $state('')
  let toggle = $state(() => {})
  const level = $derived(levels[frame?.level ?? 0]!)
  const phase = $derived(frame?.phase ?? 'title')
  const active = $derived(['building','paused','running'].includes(phase))
  const seconds = $derived(Math.ceil((limit-(frame?.time ?? 0))/30))
  let dispatch = (_batch: readonly unknown[]) => {}
  function send(input: Input) { dispatch([input]) }
  function choose(index: number) { tool = index; message = '' }
  function tile(canvas:HTMLCanvasElement,x:number,y:number) {
    const r = canvas.getBoundingClientRect()
    return pick(level,(x-r.left)*width/r.width,(y-r.top)*height/r.height)
  }
  function initialise(canvas: HTMLCanvasElement) {
    const input = createInput({ ...bindings, change(action,down,point) {
      if (!down || !frame) return
      if (!active) {
        if (action==='run' || action==='enter' || action==='build') send('next')
      } else if (action==='run' || action==='enter' && focus<0) send('run')
      else if (action==='build' || action==='enter' || action==='tile') {
        if (point) focus=tile(canvas,point.x,point.y)
        if (focus>=0) send({at:focus,action:actions[tool]!})
      } else if (action==='left' || action==='right' || action==='up' || action==='down') {
        const step = {right:1,left:-1,down:5,up:-5}[action]
        let next = focus<0?(step>0?0:24):focus+step
        while (next>=0 && next<25 && level.heights[next]===-1) next+=step
        if (next>=0 && next<25) focus=next
        dispatch([])
      } else if (action==='speed') speed=speed===1?4:1
      else if (action==='undo' || action==='redo') send(action)
      else if (action==='next' || action==='previous') choose((tool+(action==='next'?1:-1)+actions.length)%actions.length)
      else choose(Number(action)-1)
    } })
    input.area(canvas)
    const stage = createStage(canvas,{width,height,background:0x198697})
    const audio = createSound({storageKey:'factory.mute',clips:{
      click:[{frequency:330,glide:120,noise:.09,duration:.12}],
      ship:[{frequency:690,glide:980,duration:.16}],
      win:[{frequency:420,glide:1280,duration:.55,release:.3}],
      loss:[{frequency:285,glide:64,duration:.68,noise:.25}],
      error:[{frequency:160,glide:112,duration:.14}],
    }})
    muted=audio.muted
    toggle=()=>{ muted=!muted; audio.setMuted(muted) }
    const sim = createSim(), events: string[] = []
    let view: ReturnType<typeof createView> | undefined
    let disposed=false, ambient=0
    function advance(input: Input) {
      sim.step(input)
      if (input==='next'||input==='restart'||input==='load') { focus=-1; choose(0) }
      if (input!=='tick') message=''
      for (const cue of sim.events()) {
        events.push(cue)
        if (cue==='error') message=t('Choose a free tile or a machine you built.','請選空地或你蓋的機器。')
        if (cue==='reject') message=t('Port refused cargo. Check your recipe.','碼頭不收這種貨，檢查一下加工步驟。')
        if (cue==='ship') message=t('Shipment received!','收到貨物！')
        if (cue==='save') message=t('Saved for this visit.','已儲存，離開前都有效。')
        if (cue==='load') message=t('Workshop restored.','已讀取。')
        if (!testMode) audio.play(cue==='win'||cue==='loss'||cue==='ship'||cue==='error'?cue:'click')
      }
    }
    function render(alpha: number) {
      const state = sim.frame()
      if (state.phase==='title') {
        state.machines[11]={kind:'Belt',dir:0}
        state.machines[12]={kind:'Saw',dir:0}
        state.machines[13]={kind:'Belt',dir:0}
        for (let j=10;j<14;j++) state.targets[j]=j+1
      }
      saved=sim.hasSave()
      frame=state
      view?.show(state,alpha,focus,ambient)
    }
    const runner = createRunner({...sim,step(count: number) {
      ambient++
      advanceClock(count,advance)
    }},{fixed:1/30,input:()=>speed,events:()=>{},render})
    const lab = {
      id:'factory', ready:false, events, get phase(){return sim.frame().phase},
      state:sim.state, hash:()=>hash(sim.state()),
      step(batch: readonly unknown[]) { if (testMode) dispatch(batch) },
    }
    dispatch=batch=>{
      if (!lab.ready) return
      for (const i of batch) {
        if (!valid(i)) throw TypeError('Invalid factory input')
        advance(i)
      }
      render(1)
    }
    window.__lab=lab
    void Promise.all([stage.app,audio.load()]).then(([app,report])=>{
      if (disposed) return
      if (report.failed.length) warning=t('Sound unavailable','聲音無法使用')
      view=createView(app,crowd)
      render(1)
      lab.ready=true
      if (!testMode) runner.start()
    }).catch(error=>{ if (!disposed) { warning=t('Workshop unavailable','無法開啟工坊'); console.error(error) } })
    return ()=>{
      input.dispose()
      disposed=true
      lab.ready=false
      delete window.__lab
      runner.dispose()
      view?.dispose()
      audio.dispose()
      stage.dispose()
    }
  }
</script>

<Shell title={t('Tidemill','工坊')} {muted} {toggle}>
  <main>
    <section>
      <div class="line"><small>{t('ORDER','訂單')} 0{(frame?.level ?? 0)+1} / 04</small><b class={{urgent:seconds<=10}}>{t('Tide','漲潮')} · {seconds}{t('s',' 秒')}</b></div>
      <h2>{pickName(level.name,frame?.level ?? 0,names)}</h2>
      <div class="line">
        {#if level.planks}<strong>{t('Logs → Planks','原木 → 木板')}　{frame?.planks ?? 0}/{level.planks}</strong>{/if}
        {#if level.bricks}<strong>{t('Clay → Bricks','黏土 → 磚')}　{frame?.bricks ?? 0}/{level.bricks}</strong>{/if}
      </div>
    </section>
    <canvas {@attach initialise} onpointermove={e => {
      if (!active || e.pointerType !== 'mouse') return
      focus = tile(e.currentTarget,e.clientX,e.clientY)
      if (testMode) dispatch([])
    }} aria-label={t('Island workshop','島上工坊')}></canvas>
    <aside>
      {#if active}
        <p>{pickName(level.hint,frame?.level ?? 0,hints)}</p>
        <div class="tools">
          {#each actions as action,i (action)}
            <button aria-pressed={tool===i} onclick={()=>choose(i)}><span>{['⇢','✹','♨','⇈','♜','↻','×'][i]}</span>{toolNames[i]}</button>
          {/each}
        </div>
        <p class="notice" aria-live="polite">{message || descriptions[tool]}</p>
        <div class="row">
          <button disabled={!frame?.canUndo} onclick={()=>send('undo')}>{t('Undo','復原')}</button>
          <button disabled={!frame?.canRedo} onclick={()=>send('redo')}>{t('Redo','重做')}</button>
          <button onclick={()=>send('restart')}>{t('Reset','清空')}</button>
          <button onclick={()=>send('save')}>{t('Save','儲存')}</button>
          <button disabled={!saved} onclick={()=>send('load')}>{t('Load','讀取')}</button>
        </div>
        <div class="row">
          <button class="primary" onclick={()=>send('run')}>{phase==='building'?t('Start tide','開始漲潮'):phase==='running'?t('Pause','暫停'):t('Resume','繼續')}</button>
          <button onclick={()=>speed=speed===1?4:1}>{speed}×</button>
        </div>
        <footer>{t('1–7 / LB RB tools · Arrows + Enter or D-pad + A build · Space / Start run · F / Select speed','1–7 / LB RB 工具 · 方向鍵加 Enter 或十字鍵加 A 建造 · 空白鍵 / Start 開始 · F / Select 速度')}<br/>{t('Mint arrows connect. Amber needs a receiver.','綠色箭頭已接上，橘色箭頭還沒有接收端。')}</footer>
      {:else}
        <small>{t('THE ARCHIPELAGO WORKS','群島工坊')}</small>
        <h3>{phase==='title'?t('Tidemill','工坊'):phase==='lost'?t('Tide’s in!','漲潮了'):phase==='won'?t('Fleet supplied!','全部完成'):t('Order shipped!','訂單送出')}</h3>
        <p>{phase==='title'?t('Build a production line from the raw materials to the red flag. Fill four orders before high tide.','從原料蓋一條生產線通到紅旗，在漲潮前完成四張訂單。'):phase==='lost'?t('Time ran out. Plan your route before starting the tide.','時間到了。開始前先把路線排好。'):phase==='won'?t('All four harbours have their supplies.','四個港口都收到貨了。'):t('The next island is waiting.','前往下一座島。')}</p>
        <button class="primary" disabled={!frame} onclick={()=>send('next')}>{!frame?t('Loading…','載入中'):phase==='title'?t('Open workshop','開始'):phase==='lost'?t('Try again','再試一次'):phase==='won'?t('Play again','再玩一次'):t('Next island','下一座島')}　→</button>
        {#if saved}<button onclick={()=>send('load')}>{t('Load','讀取')}</button>{/if}
      {/if}
      {#if warning}<p role="alert">{warning}</p>{/if}
    </aside>
  </main>
</Shell>

<style>
  :global(body){margin:auto;width:min(95%,1210px);background:#082c39;color:#fff4d5;font:16px system-ui,sans-serif;font-variant-numeric:tabular-nums}
  main{display:grid;grid-template-columns:minmax(0,820px) 352px;gap:18px 30px;align-items:center;min-height:calc(100dvh - 65px)}
  canvas{grid-area:1/1/3/2;width:100%;border-radius:26px;touch-action:none;cursor:crosshair;box-shadow:0 8px #041e2d}
  section{align-self:end}
  aside{align-self:start;border-top:1px solid #48717a;padding-top:16px}
  .line,.row,.tools{display:flex;justify-content:space-between;align-items:center;gap:5px}
  small,footer{font: bold 13px monospace;letter-spacing:2px;color:#69e2ca}
  h2,h3{font: bold 34px Georgia,serif;margin:6px 0}
  h3{font-size:52px;letter-spacing:-2px}
  p{line-height:1.46;margin:0 0 15px;color:#c6e7e4}
  strong,b{font-size:14px;color:#ffc86b}
  .urgent{color:#ff8263}
  button{font:bold 14px system-ui;border:none;border-radius:10px;color:#fff7e1;background:#20505d;min-height:44px;flex:1;cursor:pointer;touch-action:manipulation}
  button:hover{background:#336c74}
  button:disabled{opacity:.5}
  .primary,[aria-pressed=true]{background:#ffbe52;color:#122d36}
  .primary{width:100%;font-size:18px;flex:4;min-height:52px}
  .row{margin:10px 0}
  .tools{display:grid;grid-template-columns:repeat(5,1fr)}
  .tools button{font-size:13px;padding:4px 0}
  .tools button:nth-child(6){grid-column:span 3}
  .tools button:nth-child(7){grid-column:span 2}
  span{display:block;font-size:24px;line-height:30px}
  .tools button:nth-last-child(-n+2) span{display:inline;vertical-align:middle;margin-right:6px}
  .notice{margin:8px 0;font-size:14px;color:#ffcf80}
  footer{font:13px/1.5 system-ui;letter-spacing:0}
  @media(max-width:900px){
    main{display:flex;flex-direction:column;justify-content:center;gap:12px}
    canvas{width:min(100%,540px);border-radius:16px}
    section,aside{align-self:center;width:min(100%,440px)}
    aside{border:none;padding-top:3px}
    h2{font-size:25px;margin:2px 0}
    h3{font-size:39px}
    p{margin-bottom:8px;font-size:14px}
    footer{font-size:12px}
  }
  :global(body){box-sizing:border-box;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
  :global(header a),:global(header button){display:flex;align-items:center;min-height:44px}
  @media(max-height:740px){
    :global(header){height:46px!important}
    main{gap:6px;min-height:calc(100dvh - 50px - env(safe-area-inset-top) - env(safe-area-inset-bottom))}
    footer{display:none}
    aside{padding:0;border:0}
    p,.notice{font-size:13px;line-height:16px;margin:4px 0}
    .row{margin:4px 0 0}
    .tools button{padding:0}
    .tools span{font-size:18px;line-height:21px}
    .primary{min-height:44px}
    h2{font-size:21px;margin:0}
    strong,b{font-size:13px}
  }
  @media(max-height:740px) and (orientation:portrait){
    canvas{width:min(100%,calc((100dvh - 400px - env(safe-area-inset-top) - env(safe-area-inset-bottom))*1.36))}
  }
  @media(max-height:540px) and (orientation:landscape){
    main{display:grid;grid-template-columns:minmax(0,1fr) minmax(335px,46%);gap:2px 14px}
    canvas{justify-self:center;width:min(100%,calc((100dvh - 60px)*1.36))}
    section{align-self:end}
    aside{align-self:start}
    section h2{display:none}
    .tools{gap:3px;grid-template-columns:repeat(7,1fr)}
    .tools button,.tools button:nth-child(n){grid-column:auto;font-size:12px}
    .tools button:nth-child(n) span{display:block;margin:0}
    .notice{white-space:nowrap}
  }
</style>
