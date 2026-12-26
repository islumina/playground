<script lang="ts">
  import { createLoop } from 'aiecsjs/loop'
  import { hash } from '../../src/core/hash'
  import { testMode } from '../../src/core/lab'
  import { createSound, createStage } from '../../src/platform/public'
  import Icon from '../../src/ui/Icon.svelte'
  import { steady, work } from './foreman'
  import { chance, crystal, days, forgeCost, gain, market, mean, odds, plots, resale, revenue, rigCost, slippery, tests, upkeep } from './rules'
  import { canBuild, canForge, idle, offer, upcoming } from './season'
  import { createSim, type Cue, type Input, type State } from './sim'
  import { createView } from './view'
  import Back from '../../src/ui/Back.svelte'
  import { t } from '../../src/ui/locale'

  const asked = new URLSearchParams(location.search).get('seed')
  const seed = asked !== null && /^\d{1,10}$/.test(asked) ? Number(asked) >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0]!
  const format = new Intl.NumberFormat('en-GB')
  const n = (value: number) => format.format(value).replace('-', '−')

  const shownDays = 12

  let mine = $state.raw<State>()
  let plot = $state(tests(seed)[0]!)
  let muted = $state(false)
  let warning = $state('')
  let area: HTMLElement
  let help: HTMLDialogElement
  const phase = $derived(mine?.phase ?? 'loading')
  const busy = $derived(phase !== 'open')
  // The day is settled as soon as digging starts. The panel turns the page only when the picture is done.
  const today = $derived(Math.min(days - 1, (mine?.day ?? 0) - (phase === 'digging' ? 1 : 0)))
  const prices = $derived(mine ? market(mine.seed).slice(0, today + 1) : [])
  const price = $derived(prices.at(-1) ?? mean)
  const cost = $derived(rigCost(mine?.rigs.length ?? 0))
  const level = $derived(mine?.level ?? 0)
  const top = $derived(level === odds.length)
  const order = $derived(mine && upcoming(mine))
  const deal = $derived(mine && phase === 'open' ? offer(mine, price) : { ore: mine?.ore ?? 0, price, order: false })
  const short = $derived({ rig: cost - (mine?.credits ?? 0), drill: forgeCost(level) - (mine?.credits ?? 0) })
  const reference = $derived(mine?.phase === 'closed' ? work(mine.seed, steady) : null)
  const priceLine = $derived(line(prices.slice(-shownDays), 40, 360, shownDays - 1))
  const highest = $derived(reference && mine ? Math.max(...mine.worth, ...reference.worth) : 1)
  const outcome = $derived({ up: t('Upgraded','升級成功'), broke: t('Drill broke','鑽頭壞了'), slipped: t('Broke, level lost','壞了，降一級') }[mine?.attempt ?? 'up'])

  function line(values: number[], low: number, high: number, steps: number) {
    return values.map((v, i) => `${(i / steps * 100).toFixed(2)},${(40 - (v - low) / (high - low) * 40).toFixed(2)}`).join(' ')
  }
  let dispatch: (input: Input) => void = () => {}
  let mute = () => {}
  let point = (_x: number, _y: number) => {}

  const next = () => phase === 'digging' ? dispatch({ type: 'dawn' })
    : phase === 'closed' ? dispatch({ type: 'again', seed: (mine!.seed + 1) >>> 0 })
    : phase === 'survey' ? dispatch({ type: 'build', plot }) : dispatch({ type: 'dig' })
  function move(dq: number, dr: number) {
    const from = plots[plot]!
    const to = plots.findIndex(p => p.q === from.q + dq && p.r === from.r + dr)
    if (to >= 0) select(to)
  }
  let select = (to: number) => { plot = to }
  function key(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || help.open) return
    switch (event.key) {
      case ' ': case 'Enter':
        if (event.target instanceof HTMLButtonElement && !event.target.matches('.go')) return
        if (!event.repeat) next()
        break
      case 'ArrowLeft': move(-1, 0); break
      case 'ArrowRight': move(1, 0); break
      // Rows are offset by half a plot, so up leans right and down leans left.
      case 'ArrowUp': plots.some(p => p.q === plots[plot]!.q + 1 && p.r === plots[plot]!.r - 1) ? move(1, -1) : move(0, -1); break
      case 'ArrowDown': plots.some(p => p.q === plots[plot]!.q - 1 && p.r === plots[plot]!.r + 1) ? move(-1, 1) : move(0, 1); break
      case 'b': case 'B': dispatch({ type: 'build', plot }); break
      case 's': case 'S': dispatch({ type: 'sell' }); break
      case 'u': case 'U': dispatch({ type: 'forge' }); break
      case 'm': case 'M': mute(); break
      case '?': help.showModal(); break
      default: return
    }
    event.preventDefault()
  }

  function initialise(canvas: HTMLCanvasElement) {
    const stage = createStage(canvas, { width: innerWidth, height: innerHeight, background: 0x9c7655 })
    const sim = createSim(seed)
    const sound = createSound({ storageKey: 'mining.muted', clips: {
      build: [
        { frequency: 95, glide: 48, duration: .2, gain: .5, noise: .3, attack: .002, release: .17 },
        { frequency: 740, start: .07, duration: .09, gain: .1, harmonics: [1, .5, .4], release: .08 },
      ],
      dig: [
        ...Array.from({ length: 9 }, (_, i) => ({ frequency: 62 + i % 3 * 5, start: i * .15, duration: .15, gain: .2, noise: .3, harmonics: [1, .6, .3], attack: .02, release: .07 })),
      ],
      crystal: [0, 1, 2].map(i => ({ frequency: 1480 + i * 370, start: i * .06, duration: .5, gain: .08, harmonics: [1, .2, .3], attack: .001, release: .46 })),
      sell: [0, 1, 2, 3].map(i => ({ frequency: 2100 + i * 190, start: i * .045, duration: .06, gain: .07, noise: .25, attack: .001, release: .05 })),
      up: [{ frequency: 392, duration: .16, gain: .14, harmonics: [1, .4, .2], release: .12 }, { frequency: 587, start: .12, duration: .36, gain: .14, harmonics: [1, .4, .2], release: .3 }],
      fail: [{ frequency: 210, glide: 120, duration: .3, gain: .2, noise: .15, harmonics: [1, .6, .4], release: .22 }],
    } })
    muted = sound.muted
    mute = () => { sound.setMuted(!sound.muted); muted = sound.muted }
    const events: Cue[] = []
    let view: Awaited<ReturnType<typeof createView>> | undefined
    let disposed = false, rung = false
    const loop = createLoop({
      fixed: 1 / 60,
      onUpdate(dt) {
        const over = view!.advance(dt * 1000)
        if (!rung && mine?.haul.some(h => h.crystals)) { rung = true; sound.play('crystal') }
        if (over) dispatch({ type: 'dawn' })
      },
      onRender: () => view!.draw(),
    })
    const paint = () => { if (mine) view?.show(mine, mine.phase === 'closed' ? -1 : plot) }
    select = to => { plot = to; paint() }
    point = (x, y) => { const to = view?.hit(x, y) ?? -1; if (to >= 0) select(to) }
    dispatch = input => {
      if (!lab.ready || !view) return
      sim.step(input)
      const cues = sim.events()
      if (!cues.length) return
      events.push(...cues)
      mine = sim.state()
      const cue = cues[0]!
      if (cue === 'dig') {
        rung = false
        view.start(mine)
        view.show(mine, plot)
        sound.play('dig')
        if (testMode) view.advance(700)
        else loop.start()
      } else {
        loop.stop()
        view.finish()
        if (cue === 'build' || cue === 'sell' || cue === 'up') sound.play(cue)
        if (cue === 'broke' || cue === 'slipped') sound.play('fail')
        if (cue === 'close') sound.play('up')
        if (cue === 'again') plot = tests(mine.seed)[0]!
      }
      paint()
    }
    function layout() {
      const { x, y, width, height } = area.getBoundingClientRect()
      view?.layout({ x: 0, y: 0, width: innerWidth, height: innerHeight }, { x, y, width, height })
    }
    const watch = new ResizeObserver(layout)
    const lab = {
      id: 'mining', ready: false, events, seed,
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
      mine = sim.state()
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
<canvas {@attach initialise} aria-label={t('Mining field','礦場')} onpointerdown={event => point(event.clientX, event.clientY)}></canvas>
<main class={{ ready: mine }}>
  <header>
    <Back />
    <p class="credits"><span class="sr">{t('Credits','資金')}</span>{n(mine?.credits ?? 0)}</p>
    <p class="day">{t('Day ','第 ')}{today + 1}<span>&nbsp;/&nbsp;{days}</span>{t('',' 天')}</p>
    <button class="icon" aria-label={t('How it works','玩法')} onclick={() => help.showModal()}><Icon name="help" /></button>
    <button class="icon" aria-label={t('Mute','靜音')} aria-pressed={muted} onclick={() => mute()}><Icon name={muted ? 'muted' : 'sound'} /></button>
  </header>

  <div class="field" bind:this={area}></div>

  <section class={{ closed: reference }}>
    {#if reference && mine}
      <div class="result">
        <p><b>{n(mine.credits)}</b> {t('you','你')}</p>
        <p><b>{n(reference.credits)}</b> {t('foreman','工頭')}</p>
      </div>
      <svg class="chart" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={t('Worth per day, you and the foreman','每天的身價，你和工頭')}>
        <polyline class="other" points={line(reference.worth, 0, highest, days - 1)} />
        <polyline points={line(mine.worth, 0, highest, days - 1)} />
      </svg>
    {:else}
      <div class="market">
        <svg class="chart" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={t('Ore price so far','目前為止的礦價')}>
          <path d="M0 {40 - (mean - 40) / 320 * 40}H100" />
          <polyline points={priceLine} />
        </svg>
        <p class={{ high: price >= mean }}><b>{(price / 100).toFixed(2)}</b> {t('per ore','每單位')}</p>
        <button class={['sell', { deal: deal.order }]} disabled={busy || !mine?.ore} onclick={() => dispatch({ type: 'sell' })}>
          {deal.order ? t('Deliver','交貨') : t('Sell','賣出')} {n(deal.ore)}<b>{n(revenue(deal.ore, deal.price))}</b>
        </button>
      </div>
      <p class={['order', { deal: order?.day === today }]}>
        {#if order}{order.day === today ? t('Order today: up to ','今天訂單：最多 ') : t(`Order on day ${order.day + 1}: up to `,`第 ${order.day + 1} 天訂單：最多 `)}{n(order.size)}{t(' ore at ','，單價 ')}<b>{(order.price / 100).toFixed(2)}</b>{:else}{t('No more orders','沒有訂單了')}{/if}
      </p>
      <div class="works">
        <button disabled={busy || !mine || !canBuild(mine, plot)} onclick={() => dispatch({ type: 'build', plot })}>
{mine?.rigs.includes(plot) ? t('Rig in place','已有礦機') : t('Build a rig','蓋礦機')}<b>{n(cost || rigCost(1))}{#if short.rig > 0 && !mine?.rigs.includes(plot)}<small class="short">{t('short','還差')} {n(short.rig)}</small>{/if}</b>
        </button>
        <button disabled={busy || !mine || !canForge(mine)} onclick={() => dispatch({ type: 'forge' })}>
          {#if mine?.attempt}{outcome}<b>+{level * gain}%{t(' ore',' 產量')}</b>
          {:else if top}{t('Best drill','最好的鑽頭')}<b>+{level * gain}%{t(' ore',' 產量')}</b>
          {:else}{t('Drill to ','鑽頭升到 ')}+{(level + 1) * gain}%<b>{n(forgeCost(level))}<small>{short.drill > 0 ? `${t('short','還差')} ${n(short.drill)}` : `${chance(mine?.seed ?? 0, today, level)}% ${t('chance','機率')}`}</small></b>{/if}
        </button>
      </div>
    {/if}
    <button class="go" disabled={!mine} onclick={next}>
      {phase === 'closed' ? t('New season','新的一季') : phase === 'survey' ? t('Place the first rig','放第一台礦機') : phase === 'digging' ? t('Skip','跳過') : mine && idle(mine) ? t('Repair','修理') : t('Dig','開挖')}
    </button>
    {#if warning}<p role="alert">{warning}</p>{/if}
  </section>
</main>

<dialog bind:this={help} aria-label={t('How it works','玩法')}>
  <form method="dialog"><h2>{t('Mining season','採礦季')}</h2><button class="icon" aria-label={t('Close','關閉')}><Icon name="close" /></button></form>
  <ul>
    <li>{t(`You have ${days} days. Ore and rigs are sold at the end, rigs at half price (${n(resale(2))} for the first one you buy).`,`一季 ${days} 天。最後礦和礦機都會賣掉，礦機賣半價（買的第一台是 ${n(resale(2))}）。`)}</li>
    <li>{t('The number on a plot is its ore per day. Three plots were drilled before you came, a rig shows the rest. Good plots lie next to good plots.','地上的數字是每天的產量。開始前已經試挖三塊，其他的要放礦機才知道。好地旁邊通常也是好地。')}</li>
    <li>{t(`The price swings around ${(mean / 100).toFixed(2)}. After a high day comes a low one.`,`礦價在 ${(mean / 100).toFixed(2)} 上下擺動，高的隔天會變低。`)}</li>
    <li>{t('An order pays far more, on one day only. Decide whether waiting for it is worth the money you go without.','訂單的價錢好很多，但只有一天。等不等，要看你缺不缺錢蓋礦機。')}</li>
    <li>{t(`Every rig bought costs 15% more than the last, and each costs ${upkeep} a day to run.`,`每買一台礦機，下一台貴 15%。每台每天要花 ${upkeep}。`)}</li>
    <li>{t(`One try a day on the drill, +${gain}% ore per level. The chance changes daily. A failure costs the day's digging, and from +${slippery * gain}% also a level.`,`鑽頭一天能升級一次，每級多 ${gain}% 產量，機率每天不同。失敗那天不能挖，到 +${slippery * gain}% 以後還會降一級。`)}</li>
    <li>{t(`One dig in a hundred finds a crystal worth ${crystal}, paid at once. Over a season that is nearly a third of what you earn.`,`每挖一百次大約有一次挖到水晶，馬上拿到 ${crystal}。整季算下來將近收入的三分之一。`)}</li>
    <li>{t('At the end you are compared with a foreman who works the same map by fixed rules and ignores test drills, orders and chances.','最後會跟工頭比。工頭用同一張地圖，照固定規則做，不看試挖、訂單和機率。')}</li>
  </ul>
</dialog>

<style>
  :global(:root) { --ground:#1f130c; --ink:#f7ead6; --focus:#ffb52e; --edge:#f7ead638; --amber:#ffb52e }
  canvas { position:fixed; inset:0; width:100%; height:100%; touch-action:none }
  main { position:fixed; inset:0; display:grid; grid-template-rows:auto minmax(0,1fr) auto; opacity:0; transition:opacity .4s; pointer-events:none }
  main.ready { opacity:1 }
  header,section { pointer-events:auto; background:var(--ground) }
  b { font-weight:600; font-variant-numeric:tabular-nums }

  header { display:flex; align-items:center; padding:env(safe-area-inset-top) calc(6px + env(safe-area-inset-right)) 0 calc(18px + env(safe-area-inset-left)) }
  .credits { font-size:29px; font-weight:600; line-height:52px; font-variant-numeric:tabular-nums }
  .day { flex:1; text-align:right; margin-right:10px; font-size:19px }
  .day span { opacity:.6 }

  section { padding:12px calc(18px + env(safe-area-inset-right)) calc(16px + env(safe-area-inset-bottom)) calc(18px + env(safe-area-inset-left)) }
  .market { display:grid; grid-template-columns:1fr auto auto; align-items:center; gap:14px }
  .market p { width:62px; line-height:20px }
  .market p b { display:block; font-size:25px; line-height:26px }
  .high b { color:var(--amber) }
  .chart { display:block; width:100%; height:50px; fill:none; stroke:var(--ink); stroke-width:2; overflow:visible }
  .chart * { vector-effect:non-scaling-stroke; stroke-linejoin:round }
  .chart path { stroke:var(--edge); stroke-width:1; stroke-dasharray:3 4 }
  .chart .other { stroke:var(--amber); opacity:.75 }
  section button { box-shadow:0 0 0 1px var(--edge) inset; line-height:20px; border-radius:3px }
  section button:disabled { color:#f7ead673 }
  .sell,.works button { min-height:56px; text-align:left }
  .sell { width:118px }
  .sell b,.works b { display:block; font-size:21px; line-height:23px }
  .order { font-size:18px; line-height:22px; margin-top:8px }
  .order.deal { color:var(--amber) }
  section .sell.deal { background:var(--ink); color:var(--ground) }
  .works b { white-space:nowrap }
  .works { display:grid; grid-template-columns:1fr 1.15fr; gap:8px; margin:8px 0 10px }
  small { font-size:17px; font-weight:500; margin-left:9px }
  section .go { width:100%; min-height:56px; background:var(--amber); color:#241206; font-size:24px; font-weight:600; box-shadow:none }
  .go:active { background:#ffc65c }
  .result { display:flex; justify-content:space-between; font-size:18px }
  .result b { display:block; font-size:34px; line-height:36px }
  .result p:last-child { text-align:right; color:var(--amber) }
  .closed .chart { height:84px; margin:12px 0 }
  [role=alert] { text-align:center; margin-top:10px }

  @media (min-width:900px) {
    section { box-sizing:border-box; width:min(100%,720px); margin:auto; padding-left:24px; padding-right:24px }
  }
  @media (orientation:landscape) and (max-height:560px) {
    main { grid-template:auto minmax(0,1fr) / minmax(0,1fr) 318px }
    header { grid-area:1/2; padding-left:16px }
    .field { grid-area:1/1/3/2 }
    section { grid-area:2/2; padding:4px calc(16px + env(safe-area-inset-right)) calc(12px + env(safe-area-inset-bottom)) 16px; display:flex; flex-direction:column; justify-content:space-between }
    .market { gap:10px }
    .chart { height:42px }
    .order { margin:0; font-size:17px }
    .works { margin:4px 0 }
    .short { display:none }
    .credits { font-size:25px; line-height:48px }
    .closed .chart { height:auto; flex:1; min-height:0 }
  }
  @media (prefers-reduced-motion:reduce) { main { transition:none } }
</style>
