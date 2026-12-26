<script lang="ts">
  import { onMount } from 'svelte'
  import type { Past } from '../core/store.ts'
  import { lang, number, text } from '../core/text.ts'
  import type { Game } from '../games/index.ts'

  let { game, bet, seeds, fixed, past, replay, renew, close }: {
    game: Game, bet: number, seeds: { now: string, spent?: string | undefined }, fixed: boolean, past: Past[], replay: (past: Past) => void, renew: () => void, close: () => void
  } = $props()
  let dialog: HTMLDialogElement
  onMount(() => { dialog.showModal() })

  const math = $derived(game.math)
  const heads = $derived(math.kind === 'tumble'
    ? math.tiers.map((t, i) => i + 1 < math.tiers.length ? `${t}–${math.tiers[i + 1]! - 1}` : `${t}+`) : ['3', '4', '5'])
  /** Best symbol first, in points at the current bet. */
  const rows = $derived(math.pays.map((pays, symbol) => ({
    symbol, pays: (math.kind === 'tumble' ? [...pays] : pays.slice(3)).map(pay => pay * bet / 100),
  })).reverse())
  const points = (pay: number) => number.format(pay * bet / 100)
  /** SHA-256 of the seed as text, so `printf %s <seed> | shasum -a 256` gives the same. */
  async function digest(seed: string) {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed))
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
  }
  const percent = (x: number) => (x * 100).toFixed(6) + '%'
</script>

<dialog bind:this={dialog} onclose={close} onclick={e => { if (e.target === dialog) dialog.close() }}>
  <header>
    <h2>{game.theme.name[lang]}</h2>
    <button aria-label={text.close} onclick={() => dialog.close()}>
      <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  </header>
  <table>
    <thead><tr><th></th>{#each heads as head (head)}<th>{head}</th>{/each}</tr></thead>
    <tbody>
      {#if math.kind === 'hold'}
        <tr><td><img src={game.theme.symbols[math.coin]} alt="" /></td><td colspan="3">{points(math.hold.values[0]![0])}–{points(math.hold.values.at(-1)![0])}</td></tr>
      {/if}
      {#each rows as row (row.symbol)}
        <tr><td><img src={game.theme.symbols[row.symbol]} alt="" /></td>{#each row.pays as pay, i (i)}<td>{number.format(pay)}</td>{/each}</tr>
      {/each}
    </tbody>
  </table>
  {#each game.facts[lang] as line (line)}<p>{line}</p>{/each}
  {#if math.kind === 'hold'}
    <h3>{text.lines}</h3>
    <div class="lines">
      {#each math.lines as line, i (i)}
        <svg viewBox="-1 -1 10 6"><path class="grid" d="M0 0h8M0 2h8M0 4h8" /><path d={'M' + line.map((row, column) => `${column * 2} ${row * 2}`).join('L')} /></svg>
      {/each}
    </div>
  {/if}
  <dl>
    <div><dt>{text.rtp}</dt><dd>{percent(game.figures.rtp)}</dd></div>
    <div><dt>{text.hit}</dt><dd>{(game.figures.hit * 100).toFixed(1)}%</dd></div>
    <div><dt>{text.back}</dt><dd>{(game.figures.back * 100).toFixed(1)}%</dd></div>
    <div><dt>{text.feature}</dt><dd>{text.about} {(1 / game.figures.feature).toFixed(0)} {text.oneIn}</dd></div>
    <div><dt>{text.most}</dt><dd>×{number.format(math.cap / 100)}</dd></div>
  </dl>
  {#if past.length}
    <h3>{text.past}</h3>
    <div class="heads"><span>{text.round}</span><span>{text.bet}</span><span>{text.win}</span></div>
    <ul>
      {#each past as p ((p.seed ?? '') + p.round)}
        <li><button aria-label={`${text.replay} ${p.round}`} onclick={() => replay(p)}>
          <span>#{p.round}</span><span>{p.bet}</span><span class="pay">{number.format(p.pay * p.bet / 100)}</span>
          <svg viewBox="0 0 24 24"><path d="M8 5.5v13l10-6.5z" /></svg>
        </button></li>
      {/each}
    </ul>
  {/if}
  {#if fixed}
    <p class="seed">{text.seed} {seeds.now}<br />{text.fixed}</p>
  {:else}
    <p class="seed">{text.hash} {#await digest(seeds.now) then hash}{hash}{:catch}-{/await}</p>
    {#if seeds.spent}<p class="seed">{text.spent} {seeds.spent}</p>{/if}
    <button class="renew" onclick={renew}>{text.renew}</button>
  {/if}
  <p class="seed">{text.play}</p>
</dialog>

<style>
  dialog { border: 0; padding: 0 20px 20px; width: min(420px, 100vw); max-width: none; box-sizing: border-box; height: 100dvh; max-height: none; margin: 0 0 0 auto; background: #f7f4ee; color: #26211b; overflow-y: auto; overscroll-behavior: contain; font: 16px/1.5 "Avenir Next", "PingFang TC", "Noto Sans TC", system-ui, sans-serif }
  dialog::backdrop { background: rgb(0 0 0 / .45) }
  header { position: sticky; top: 0; background: #f7f4ee; display: flex; justify-content: space-between; align-items: center; padding-top: max(10px, env(safe-area-inset-top)); z-index: 1 }
  h2 { font-size: 20px; margin: 0; font-weight: 600 }
  h3 { font-size: 16px; margin: 20px 0 4px; font-weight: 600 }
  table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; margin-bottom: 12px }
  th { font-weight: 500; text-align: right; color: #6d6459; font-size: 14px }
  td { text-align: right; padding: 1px 0 } td:first-child { text-align: left }
  img { width: 44px; height: 44px; object-fit: contain; display: block }
  p { margin: 6px 0 }
  dl { margin: 18px 0 0; font-variant-numeric: tabular-nums }
  dl div { display: flex; justify-content: space-between; padding: 3px 0 }
  dt { color: #6d6459 } dd { margin: 0 }
  ul { list-style: none; margin: 0; padding: 0; font-variant-numeric: tabular-nums }
  button { font: inherit; color: inherit; background: none; border: 0; min-width: 44px; min-height: 44px; cursor: pointer }
  .lines { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px 12px }
  .lines svg { width: 100%; height: auto; stroke: #b0391f; stroke-width: .7 }
  .lines .grid { stroke: #ded6c9; stroke-width: .5 }
  .heads { font-size: 14px; color: #6d6459 }
  .heads, li button { width: 100%; display: grid; grid-template-columns: 1fr 1fr 1fr 24px; text-align: right; align-items: center; padding: 0 }
  .pay { font-weight: 600 }
  .heads span:first-child, li span:first-child { text-align: left; color: #6d6459 }
  svg { width: 22px; height: 22px; display: block; margin: auto; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round; stroke-linecap: round }
  .renew { border: 1px solid #b9ae9f; border-radius: 8px; padding: 0 14px }
  .seed { font-size: 13px; color: #6d6459; overflow-wrap: anywhere; margin-top: 16px }
</style>
