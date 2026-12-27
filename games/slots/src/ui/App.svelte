<script lang="ts">
  import { createInput } from '../../../../src/input'
  import { bindings } from '../../controls'
  import { onMount } from 'svelte'
  import { bets, browserStorage, createStore, key as saved, type Past } from '../core/store.ts'
  import { lang, number, text } from '../core/text.ts'
  import { games, type Game } from '../games/index.ts'
  import { createSound } from '../platform/sound.ts'
  import { createStage } from '../platform/stage.ts'
  import { createSession, type Phase, type Session } from '../view/session.ts'
  import Back from '../../../../src/ui/Back.svelte'
  import Info from './Info.svelte'

  const query = new URLSearchParams(location.search)
  const held = query.get('test') === '1'
  const asked = { seed: query.get('seed')?.toLowerCase(), round: Number(query.get('round')), game: query.get('game') }
  const legal = asked.seed && /^[0-9a-f]{64}$/.test(asked.seed) ? asked.seed : undefined
  const store = createStore(browserStorage(), legal)
  const fixed = store.refused ? undefined : legal
  const all = games as Record<string, Game>
  const names = Object.keys(all)
  const opening = asked.game ?? store.save.game
  const first = Object.hasOwn(all, opening) ? opening : names[0]!
  if (fixed && Number.isSafeInteger(asked.round + 1) && asked.round > 0) store.save.rounds[first] = asked.round

  let canvas: HTMLCanvasElement
  let table: HTMLElement
  let session: Session | undefined
  let current = $state(first)
  let phase = $state<Phase>('loading')
  let points = $state(store.save.points)
  let bet = $state(store.save.bet)
  let staked = $state(store.save.bet)
  let won = $state(0)
  let multiplier = $state(1)
  let free = $state<number | null>(null)
  let muted = $state(false)
  let info = $state(false)
  let failed = $state(false)
  let past = $state(store.save.past[first] ?? [])
  let seeds = $state.raw({ now: store.save.seed, spent: store.save.spent })
  let note = $state(store.refused ? text.liveSeed : asked.seed !== undefined && !fixed ? text.badSeed : '')
  let again = $state<Past | null>(null)
  const game = $derived(all[current]!)
  const poor = $derived(phase === 'idle' && points < bet)
  const short = $derived(poor && points < bets[0])
  const sound = createSound()
  muted = sound.muted

  function measure() {
    const r = table.getBoundingClientRect()
    session?.layout(canvas.clientWidth, canvas.clientHeight, { x: r.x, y: r.y, width: r.width, height: r.height })
  }

  function clear() {
    won = 0
    multiplier = 1
    note = ''
    again = null
  }

  async function choose(name: string) {
    if (phase !== 'failed' && (name === current || phase !== 'idle')) return
    current = name
    clear()
    past = store.save.past[name] ?? []
    try { await session?.load(name) } catch (error) { console.error(error) }
  }

  async function spin() {
    if (info) return
    if (poor) {
      clear()
      if (short) { store.refill(); points = store.save.points } else {
        set(bets.findLast(b => b <= points)!)
        note = `${text.lowered} ${bet}`
      }
      return
    }
    if (phase === 'idle') { clear(); staked = bet }
    await session?.spin()
    past = store.save.past[current] ?? []
  }

  function change(by: number) {
    const next = bets[bets.indexOf(bet as never) + by]
    if (!next || phase !== 'idle') return
    note = ''
    set(next)
  }

  function set(next: number) {
    store.set({ bet: next })
    bet = next
  }

  /** Another tab has played. */
  function elsewhere(event: StorageEvent) {
    if (event.key !== saved) return
    store.sync()
    if (phase !== 'playing') points = store.save.points
    seen()
  }

  /** The history and the seeds, from the save. */
  function seen() {
    past = store.save.past[current] ?? []
    seeds = { now: store.save.seed, spent: store.save.spent }
  }

  function renew() {
    store.renew()
    seen()
  }

  function replay({ round, bet: stake, seed }: Past) {
    info = false
    clear()
    staked = stake
    again = { round, bet: stake, pay: 0 }
    void session?.replay(round, stake, seed)
  }

  function mute() { muted = !muted; sound.setMuted(muted) }

  onMount(() => {
    const input = createInput({ ...bindings, change(action,down) {
      if (!down || info) return
      if (action === 'spin') void spin()
      else if (action === 'mute') mute()
      else if (action === 'up' || action === 'down') change(action === 'up' ? 1 : -1)
      else if (action === 'previous' || action === 'next')
        void choose(names[(names.indexOf(current) + (action === 'next' ? 1 : -1) + names.length) % names.length]!)
      else void choose(action)
    } })
    const stage = createStage(canvas, all[first]!.theme.background)
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const observer = new ResizeObserver(measure)
    let gone = false
    void stage.app.then(async app => {
      if (gone) return
      session = createSession(app, { store, sound, games: all, still, held })
      session.events.on('phase', value => { phase = value; if (value === 'idle') points = store.save.points })
      session.events.on('points', value => { points = value })
      session.events.on('won', value => { won = value })
      session.events.on('multiplier', value => { multiplier = value })
      session.events.on('free', value => { free = value })
      measure()
      observer.observe(table)
      observer.observe(canvas)
      Object.assign(window, { __slots: { session, store } })
      await session.load(first)
      measure()
    }).catch((error: unknown) => { console.error(error); if (!session) failed = true })
    return () => { gone = true; input.dispose(); observer.disconnect(); session?.dispose(); sound.dispose(); stage.dispose() }
  })
</script>

<svelte:window onstorage={elsewhere} />

<main style:--ink={game.theme.ink} style:--accent={game.theme.accent} style:--on={game.theme.onAccent}
  onpointermove={e => session?.look(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1)}>
  <canvas bind:this={canvas} aria-label={game.theme.name[lang]}></canvas>

  <nav aria-label={text.games}>
    <Back />
    {#each names as name (name)}
      <button class={['tab', { on: name === current }]} aria-pressed={name === current} disabled={phase !== 'idle' && phase !== 'failed' && name !== current} onclick={() => choose(name)}>
        {all[name]!.theme.name[lang]}
      </button>
    {/each}
  </nav>
  <div class="tools">
    <button aria-label={text.info} disabled={phase !== 'idle'} onclick={() => { info = true }}>
      <svg viewBox="0 0 24 24"><path d="M12 10.5v6.5M12 6.8v.4" /><circle cx="12" cy="12" r="9.2" /></svg>
    </button>
    <button aria-label={text.sound} aria-pressed={!muted} onclick={mute}>
      <svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />{#if muted}<path d="M16 9.5l5 5M21 9.5l-5 5" />{:else}<path d="M15.5 9a4.5 4.5 0 010 6M18 6.5a8 8 0 010 11" />{/if}</svg>
    </button>
  </div>

  <div class="table" bind:this={table}></div>

  <div class="won" aria-live="polite">
    {#if again}<small class="again"><span>{text.replay} #{again.round}</span> <span>{text.bet} {again.bet}</span></small>{:else if note}<small>{note}</small>{/if}
    {#if won}<strong>{number.format(won * staked / 100)}</strong>{/if}
    {#if multiplier > 1}<span>×{multiplier}</span>{/if}
    {#if free !== null}<span>{text.free} {free}</span>{/if}
  </div>

  <footer>
    <div class="points"><small>{text.points}{#if fixed}{text.unsaved}{/if}</small><b>{number.format(points)}</b></div>
    <button class={['spin', { busy: phase === 'playing' }]} disabled={phase === 'loading' || phase === 'failed'} aria-label={short ? text.refill : text.spin} onclick={spin}>
      {#if short}<span>+10,000</span>{:else}
        <svg viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 11-2.6-5.7M17.5 2.8v4h-4" /></svg>{/if}
    </button>
    <div class="bet">
      <button aria-label={text.less} disabled={phase !== 'idle' || bet === bets[0]} onclick={() => change(-1)}>−</button>
      <div><small>{text.bet}</small><b>{bet}</b></div>
      <button aria-label={text.more} disabled={phase !== 'idle' || bet === bets.at(-1)} onclick={() => change(1)}>+</button>
    </div>
  </footer>
  {#if failed || phase === 'failed'}<p class="failed" role="alert">{text.failed}</p>{/if}
  {#if info}<Info {game} {bet} {seeds} fixed={!!fixed} {past} {replay} {renew} close={() => { info = false }} />{/if}
</main>

<style>
  :global(html), :global(body) { margin: 0; height: 100%; overflow: hidden; background: #111; overscroll-behavior: none }
  main {
    position: fixed; inset: 0; color: var(--ink); user-select: none; -webkit-user-select: none; touch-action: manipulation;
    font: 16px/1.35 "Avenir Next", "PingFang TC", "Noto Sans TC", system-ui, sans-serif;
    padding: max(8px, env(safe-area-inset-top)) max(10px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(10px, env(safe-area-inset-left));
    display: grid; grid-template: "nav tools" 48px "table table" 1fr "won won" 52px "foot foot" 96px / 1fr auto;
  }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block }
  /* Shade behind the text, whatever the picture is. */
  main::before { content: ''; position: absolute; inset: 0; z-index: 1; pointer-events: none; background: linear-gradient(rgb(0 0 0 / .5), transparent 90px), linear-gradient(transparent calc(100% - 230px), rgb(0 0 0 / .55) calc(100% - 60px)) }
  nav, .tools, .won, footer { position: relative; z-index: 2 }
  nav { grid-area: nav; display: flex; gap: 2px; min-width: 0 }
  .tools { grid-area: tools; display: flex }
  .table { grid-area: table; min-width: 0; min-height: 0; margin: 4px 0 }
  .won { grid-area: won; display: flex; flex-wrap: wrap; gap: 0 14px; align-items: center; justify-content: center; font-variant-numeric: tabular-nums; text-shadow: 0 1px 8px rgb(0 0 0 / .7) }
  .won strong { font-size: 36px; font-weight: 600; letter-spacing: .01em; line-height: 1 }
  .won small { flex-basis: 100%; text-align: center; opacity: .95; font-size: 14px }
  .won > span { font-size: 20px; color: var(--ink); opacity: .9 }
  .again span { white-space: nowrap; margin-right: 6px }
  footer { grid-area: foot; display: grid; grid-template-columns: 1fr 88px 1fr; align-items: center; width: 100%; max-width: 620px; justify-self: center; text-shadow: 0 1px 6px rgb(0 0 0 / .7) }
  button { font: inherit; color: inherit; background: none; border: 0; min-width: 44px; min-height: 44px; padding: 0 10px; cursor: pointer; text-shadow: inherit; -webkit-tap-highlight-color: transparent }
  button:disabled { cursor: default; opacity: .4 }
  button:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; border-radius: 8px }
  .tab { opacity: .78; text-shadow: 0 1px 6px rgb(0 0 0 / .8); white-space: nowrap }
  .tab.on, .tab.on:disabled { opacity: 1; font-weight: 600; box-shadow: inset 0 -2px var(--accent) }
  svg { width: 24px; height: 24px; display: block; margin: auto; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; filter: drop-shadow(0 1px 3px rgb(0 0 0 / .6)) }
  small { display: block; font-size: 13px; opacity: .75 }
  b { font-weight: 600; font-size: 20px; font-variant-numeric: tabular-nums }
  .bet { display: flex; justify-content: flex-end; align-items: center; text-align: center }
  .bet div { min-width: 44px }
  .bet button { font-size: 26px }
  .spin { width: 84px; height: 84px; border-radius: 50%; background: var(--accent); color: var(--on); padding: 0; justify-self: center; text-shadow: none; box-shadow: 0 3px 14px rgb(0 0 0 / .45) }
  .spin svg { width: 40px; height: 40px; filter: none; stroke-width: 2 }
  .spin.busy { opacity: .72 }
  .spin:active { transform: scale(.96) }
  .spin span { font-weight: 700; font-size: 15px }
  .failed { position: absolute; inset: 40% 10% auto; text-align: center; z-index: 3 }
  @media (max-width: 420px) { .tab { padding: 0 4px; font-size: 15px } }
  @media (max-width: 380px) { .tab { padding: 0 2px; font-size: 14px } }
  @media (max-width: 340px) { nav { gap: 0 } .tab { padding: 0; font-size: 12px } }
  @media (orientation: landscape) and (max-height: 620px) {
    main { grid-template: "nav table tools" 48px "won table foot" 1fr / 132px 1fr 132px; }
    main::before { background: linear-gradient(90deg, rgb(0 0 0 / .55) 40px, transparent 190px, transparent calc(100% - 210px), rgb(0 0 0 / .55) calc(100% - 50px)) }
    nav { flex-direction: column; align-items: flex-start }
    nav { grid-row: 1 / 2 }
    .tools { justify-content: flex-end }
    .won small { flex-basis: auto; text-align: left }
    .won { flex-direction: column; flex-wrap: nowrap; justify-content: flex-end; gap: 2px; padding-bottom: 8px; align-items: flex-start }
    .won strong { font-size: 28px }
    footer { grid-template: "spin" 1fr "bet" auto "points" auto / 1fr; justify-items: center; gap: 4px; text-align: center }
    .spin { grid-area: spin } .bet { grid-area: bet } .points { grid-area: points }
  }
</style>
