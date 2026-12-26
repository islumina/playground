<script lang="ts">
  import { createLoop } from 'aiecsjs/loop'
  import { hash } from '../../src/core/hash'
  import { testMode } from '../../src/core/lab'
  import { createSound, createStage } from '../../src/platform/public'
  import Icon from '../../src/ui/Icon.svelte'
  import { gauges, hands, modes, type Mode } from './rules'
  import { createSim, type Cue, type Input, type State } from './sim'
  import { createView } from './view'
  import Back from '../../src/ui/Back.svelte'
  import { t } from '../../src/ui/locale'

  const query = new URLSearchParams(location.search), asked = query.get('seed')
  const seed = asked !== null && /^\d{1,10}$/.test(asked) ? Number(asked) >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0]!
  const wanted = Number(query.get('mode') ?? 0)
  const first = (wanted === 1 || wanted === 2 ? wanted : 0) satisfies Mode
  const names = [t('Red','紅'), t('Blue','藍'), t('Yellow','黃')]

  let bench = $state.raw<State>()
  let picked = $state(-1)
  let focus = $state(-1)
  let muted = $state(false)
  let warning = $state('')
  let area: HTMLElement
  let help: HTMLDialogElement
  const phase = $derived(bench?.phase ?? 'loading')
  const even = $derived(phase === 'fair')
  const meters = $derived(bench ? gauges(bench.owners, bench.mode) : [])
  const scale = $derived([[t('Red before blue','紅比藍先'), 36], [t('Goes first','拿到先手'), 216], [t('Finishing order','完整順序'), 216]][bench?.mode ?? first] as [string, number])
  const swaps = $derived(bench?.trail.length ?? 0)
  const words = $derived.by(() => {
    if (!bench) return ''
    const thrown = bench.thrown.map((n, die) => ({ n, die })).sort((a, b) => b.n - a.n)
    if (thrown.length) return t(`${names[thrown[0]!.die]} goes first`,`${names[thrown[0]!.die]}色先手`)
    if (even) return swaps <= bench.par ? t(`Fair in ${swaps}, the fewest possible`,`換 ${swaps} 次就公平，已經是最少`) : t(`Fair in ${swaps}. It can be done in ${bench.par}`,`換 ${swaps} 次公平了，最少只要 ${bench.par} 次`)
    return swaps ? t(`${swaps} of ${bench.par} swaps`,`換了 ${swaps} 次，最少 ${bench.par} 次`) : t(`${bench.par} ${bench.par === 1 ? 'swap makes' : 'swaps make'} it fair`,`換 ${bench.par} 次就能公平`)
  })

  let dispatch: (input: Input) => void = () => {}
  let mute = () => {}
  let point = (_x: number, _y: number) => {}
  let paint = () => {}
  let columns = () => 6

  function choose(number: number) {
    if (!bench || even) return
    if (picked < 0 || bench.owners[picked - 1] === bench.owners[number - 1]) {
      picked = picked === number ? -1 : number
      paint()
    } else dispatch({ type: 'swap', a: picked, b: number })
  }
  const next = () => dispatch({ type: even ? 'next' : 'throw' })
  function key(event: KeyboardEvent) {
    if (!bench || event.altKey || event.ctrlKey || event.metaKey || help.open) return
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
    if (step) {
      const rows = hands(bench.owners, modes[bench.mode].dice)
      if (focus < 0) focus = rows[0]![0]!
      else {
        const die = bench.owners[focus - 1]!, place = rows[die]!.indexOf(focus), wide = columns()
        const across = place % wide + step[0]!, down = die * 6 / wide + Math.floor(place / wide) + step[1]!
        if (across >= 0 && across < wide) focus = rows.flat()[down * wide + across] ?? focus
      }
      paint()
    } else switch (event.key) {
      case ' ': case 'Enter':
        if (event.target instanceof HTMLButtonElement) return
        if (!event.repeat) { if (even) next(); else if (focus > 0) choose(focus) }
        break
      case 'z': case 'Z': case 'Backspace': dispatch({ type: 'undo' }); break
      case 'h': case 'H': dispatch({ type: 'hint' }); break
      case 't': case 'T': dispatch({ type: 'throw' }); break
      case 'm': case 'M': mute(); break
      case 'Escape': picked = -1; paint(); break
      case '?': help.showModal(); break
      default: return
    }
    event.preventDefault()
  }

  function initialise(canvas: HTMLCanvasElement) {
    const stage = createStage(canvas, { width: innerWidth, height: innerHeight, background: 0x8a6a48 })
    const sim = createSim(seed, first)
    const sound = createSound({ storageKey: 'dicesmith.muted', clips: {
      swap: [0, .3].map(start => ({ frequency: 640, glide: 420, start, duration: .05, gain: .2, noise: .3, harmonics: [1, .4, .2], attack: .001, release: .045 })),
      hint: [{ frequency: 880, duration: .1, gain: .1, harmonics: [1, .3], release: .08 }],
      throw: [.16, .24, .33, .40, .47].map((start, i) => ({ frequency: 230, glide: 110, start, duration: .06, gain: .3 - i * .04, noise: .35, attack: .001, release: .05 })),
      fair: [440, 554, 659, 880].map((frequency, i) => ({ frequency, start: .3 + i * .08, duration: .55, gain: .1, harmonics: [1, .3, .15], release: .46 })),
    } })
    muted = sound.muted
    mute = () => { sound.setMuted(!sound.muted); muted = sound.muted }
    const events: Cue[] = []
    let view: Awaited<ReturnType<typeof createView>> | undefined
    let disposed = false
    const still = matchMedia('(prefers-reduced-motion:reduce)')
    const loop = createLoop({
      fixed: 1 / 60,
      onUpdate(dt) { if (view!.advance(dt * 1000)) loop.stop() },
      onRender: () => view!.draw(),
    })
    paint = () => { if (bench) view?.show(bench, picked, focus) }
    columns = () => view?.columns ?? 6
    point = (x, y) => {
      const number = view?.hit(x, y) ?? -1
      focus = -1
      if (number > 0) choose(number)
      else if (picked > 0) { picked = -1; paint() }
    }
    dispatch = input => {
      if (!lab.ready || !view) return
      const last = sim.state().trail.at(-1)
      sim.step(input)
      const cues = sim.events()
      if (!cues.length) return
      events.push(...cues)
      bench = sim.state()
      const cue = cues[0]!
      const moved = cue === 'swap' || cue === 'fair' ? bench.trail.at(-1)! : cue === 'undo' ? last! : []
      if (cue !== 'throw' && cue !== 'hint') picked = -1
      if (cue === 'next' || cue === 'mode') focus = -1
      if (cue === 'throw') view.throw()
      if (cue === 'fair') { sound.play('swap'); sound.play('fair') }
      else if (cue === 'swap' || cue === 'undo') sound.play('swap')
      else if (cue === 'throw' || cue === 'hint') sound.play(cue)
      view.show(bench, picked, focus, moved)
      if (testMode || still.matches) { view.finish(); view.draw() }
      else if (moved.length || cue === 'throw') loop.start()
    }
    function layout() {
      const { x, y, width, height } = area.getBoundingClientRect()
      view?.layout({ x: 0, y: 0, width: innerWidth, height: innerHeight }, { x, y, width, height })
    }
    const watch = new ResizeObserver(layout)
    const lab = {
      id: 'dicesmith', ready: false, events, seed,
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
      bench = sim.state()
      paint()
      watch.observe(area)
      layout()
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
<canvas {@attach initialise} aria-label={t('Bench','工作檯')} onpointerdown={event => point(event.clientX, event.clientY)}></canvas>
<main class={{ ready: bench }}>
  <header>
    <Back />
    <div class="modes" role="group" aria-label={t('What has to be fair','要公平的是什麼')}>
      {#each modes as { name }, i (i)}
        <button aria-pressed={(bench?.mode ?? first) === i} onclick={() => dispatch({ type: 'mode', mode: i as Mode })}>{name}</button>
      {/each}
    </div>
    <button class="icon" aria-label={t('How it works','玩法')} onclick={() => help.showModal()}><Icon name="help" /></button>
    <button class="icon" aria-label={t('Mute','靜音')} aria-pressed={muted} onclick={() => mute()}><Icon name={muted ? 'muted' : 'sound'} /></button>
  </header>
  <div class="bench" bind:this={area}></div>
  <section>
    <p class="scale">{scale[0]}{t(`: ${meters[0]?.fair} throws in ${scale[1]} is fair`,`：${scale[1]} 種結果各佔 ${meters[0]?.fair} 種才公平`)}</p>
    <ul class={['meters', { six: meters.length > 3 }]}>
      {#each meters as { dice, count, fair }, i (i)}
        <li class={{ even: count === fair }} aria-label={t(`${dice.length > 1 ? dice.map(d => names[d]).join(' before ') : names[dice[0]!] + ' first'}: ${count} of ${scale[1]} throws`,`${dice.length > 1 ? dice.map(d => names[d]).join('、') + '的順序' : names[dice[0]!] + '色先手'}：${scale[1]} 種裡有 ${count} 種`)}>
          <span aria-hidden="true">{#each dice as die, j (j)}<i class={'die' + die}>{names[die]![0]}</i>{/each}</span>
          <div class="bar" style:--count={Math.min(100, count / fair * 50) + '%'}></div>
          <b>{count}</b>
        </li>
      {/each}
    </ul>
    <p class="words" role="status">{warning || words}</p>
    <div class="row">
      <button class="icon" aria-label={t('Undo','復原')} disabled={even || !swaps} onclick={() => dispatch({ type: 'undo' })}><Icon name="undo" /></button>
      <button disabled={!bench || even || !!bench.hint} onclick={() => dispatch({ type: 'hint' })}>{t('Hint','提示')}</button>
      <button class={{ go: !even }} disabled={!bench} onclick={() => dispatch({ type: 'throw' })}>{t('Throw','擲骰')}</button>
      {#if even}<button class="go" onclick={next}>{t('Next set','下一組')}</button>{/if}
    </div>
  </section>
</main>

<dialog bind:this={help} aria-label={t('How it works','玩法')}>
  <form method="dialog"><h2>{t('Fair dice','先手骰工坊')}</h2><button class="icon" aria-label={t('Close','關閉')}><Icon name="close" /></button></form>
  <ul>
    <li>{t('Each player throws one die and the highest number goes first. No number is used twice, so there are no ties.','每人擲一顆，數字最大的先手。數字不重複，所以不會平手。')}</li>
    <li>{t('Swap numbers between the dice until every bar ends at the line in the middle. The bars count all possible throws.','在骰子之間交換數字，讓每一條都停在中線。長條算的是所有可能的結果。')}</li>
    <li>{t(`${modes[0].name}: either die wins 18 throws in 36.`,`${modes[0].name}：36 種結果裡，兩顆各贏 18 種。`)}</li>
    <li>{t(`${modes[1].name}: three dice, and each goes first in 72 throws of 216. Who comes second may still lean.`,`${modes[1].name}：三顆骰子，216 種結果裡各有 72 種先手。第二名不一定公平。`)}</li>
    <li>{t(`${modes[2].name}: all six finishing orders come up 36 times in 216. Only 11 ways of numbering three dice do this.`,`${modes[2].name}：六種順序在 216 種結果裡各出現 36 種。三顆骰子只有 11 種編法做得到。`)}</li>
  </ul>
</dialog>

<style>
  :global(:root) { --ground:#241a12; --ink:#f4e9d6; --focus:#f0bd55 }
  canvas { position:fixed; inset:0; width:100%; height:100%; touch-action:none }
  main { position:fixed; inset:0; display:grid; grid-template-rows:auto minmax(0,1fr) auto; opacity:0; transition:opacity .4s; pointer-events:none }
  main.ready { opacity:1 }
  header,section { pointer-events:auto; background:var(--ground) }
  header { display:flex; align-items:center; padding:calc(2px + env(safe-area-inset-top)) calc(6px + env(safe-area-inset-right)) 2px calc(8px + env(safe-area-inset-left)) }
  .modes { flex:1; font-size:18px; white-space:nowrap }
  .modes button { min-width:44px; padding:0 7px; opacity:.72 }
  .modes [aria-pressed=true] { opacity:1; font-weight:600; text-decoration:underline; text-decoration-thickness:2px; text-underline-offset:6px }
  .bench { margin:6px 8px }
  section { padding:14px calc(18px + env(safe-area-inset-right)) calc(16px + env(safe-area-inset-bottom)) calc(18px + env(safe-area-inset-left)) }
  .scale { font-size:16px; line-height:20px; margin-bottom:8px; opacity:.8 }
  .meters { list-style:none; display:grid; gap:7px }
  li { line-height:22px }
  .meters li { display:grid; grid-template-columns:auto 1fr 30px; gap:12px; align-items:center }
  .meters span { display:flex; gap:3px }
  i { width:22px; border-radius:4px; text-align:center; font-style:normal; font-weight:600; font-size:15px; color:#fff }
  .die0 { background:#9c2a22 } .die1 { background:#2d5688 } .die2 { background:#d39a2c; color:#241a12 }
  .bar { position:relative; height:10px; background:linear-gradient(var(--ink) 0 0) 0 / var(--count) 100% no-repeat #f4e9d626; transition:background-size .3s }
  .bar::after { content:''; position:absolute; left:50%; top:-5px; bottom:-5px; width:2px; margin-left:-1px; background:var(--focus) }
  .meters b { font-weight:600; font-size:20px; text-align:right; font-variant-numeric:tabular-nums }
  .even .bar { background-image:linear-gradient(var(--focus) 0 0) }
  .even b { color:var(--focus) }
  .six { grid-template-columns:1fr 1fr; gap:7px 20px }
  .six li { gap:8px; grid-template-columns:auto 1fr 25px }
  .words { text-align:center; font-size:19px; line-height:24px; margin:12px auto 10px }
  .row { display:grid; grid-template-columns:56px 1fr; grid-auto-flow:column; grid-auto-columns:1.35fr; gap:8px }
  .row button { min-height:54px; border-radius:3px; box-shadow:0 0 0 1px #f4e9d640 inset; font-size:19px }
  .row button:disabled { color:#f4e9d666 }
  .row .go { background:#efe0c4; color:#241a12; font-size:22px; font-weight:600; box-shadow:none }

  @media (max-width:380px) { .modes { font-size:17px } .modes button { padding:0 4px } }
  @media (max-width:340px) { .modes { font-size:15px } .modes button { padding:0 2px } }
  @media (min-width:700px) { section > * { width:min(100%,600px); margin-left:auto; margin-right:auto } }
  @media (orientation:landscape) and (max-height:560px) {
    main { grid-template:auto minmax(0,1fr) / minmax(0,1fr) 340px }
    header { grid-area:1/2 }
    .modes { font-size:16px }
    .modes button { padding:0 4px }
    .bench { grid-area:1/1/3/2 }
    section { grid-area:2/2; padding:8px calc(14px + env(safe-area-inset-right)) calc(12px + env(safe-area-inset-bottom)) 14px; display:flex; flex-direction:column; justify-content:space-between }
    .scale { margin-bottom:0 }
    .words { margin:4px auto }
    .six { gap:6px 12px }
    .six li { gap:6px }
    .six i { width:19px }
  }
  @media (prefers-reduced-motion:reduce) { main,.bar { transition:none } }
</style>
