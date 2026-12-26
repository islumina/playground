<script lang="ts">
  import Table from '../../src/table/Table.svelte'
  import { t } from '../../src/ui/locale'
  import { grid } from './grid'
  import { flies, hits, most, pads, pays, rules, type Bet, type Move, type Round } from './rules'
  import { createView } from './view'

  const land: Move = { type: 'land' }
  let bet = $state<Bet>({ picks: [6, 13, 17, 24, 31] })
  let width = $state(0)
  let height = $state(0)
  /** The pad the arrow keys stand on, shown once they are used. */
  let cursor = $state<number | null>(null)
  const layout = $derived(width && height ? grid(width, height) : null)

  function toggle(pad: number) {
    const { picks } = bet
    if (picks.includes(pad)) bet.picks = picks.filter(other => other !== pad)
    else if (picks.length < most) bet.picks = [...picks, pad].sort((a, b) => a - b)
  }
  /** As many random pads as were chosen before. This has no part in the result. */
  function scatter() {
    const left = Array.from({ length: pads }, (_, i) => i), n = bet.picks.length || 5
    bet.picks = Array.from({ length: n }, () => left.splice(Math.floor(Math.random() * left.length), 1)[0]!).sort((a, b) => a - b)
  }
  /** Hits of the last round, while its pads are still chosen. */
  const found = (last: Round | null | undefined) => last?.landed && last.picks.join() === bet.picks.join() ? hits(last) : -1
  const short = (hundredths: number) => hundredths % 100 ? (hundredths / 100).toFixed(2) : String(hundredths / 100)
</script>

<Table title={t('Firefly pond', '螢火池')} ground={0x0d1f22} {rules} {bet} {createView}
  clips={{
    fly: [{ frequency: 1250, glide: 1050, duration: .12, gain: .045, harmonics: [1, .2], release: .1 }],
    hit: [{ frequency: 880, duration: .5, gain: .12, harmonics: [1, .25, .1], release: .45 }],
    win: [659, 880, 1319].map((frequency, i) => ({ frequency, start: .1 + i * .1, duration: .7, gain: .1, harmonics: [1, .25, .08], release: .6 })),
  }}
  sound={cue => cue === 'win' ? 'win' : null}
  go={table => table?.phase === 'playing' ? { label: t('Release', '放螢火蟲'), move: land } : bet.picks.length ? { label: t('Release', '放螢火蟲') } : { label: t('Choose pads', '先選荷葉'), off: true }}
  mark={round => `${hits(round)}/${round.picks.length}`}
  aim={(action, _send, { phase }) => {
    if (phase === 'playing') return
    if (action === 'swap') toggle(cursor ??= 0)
    else if (action === 'left' || action === 'right') cursor = cursor === null ? 0 : (cursor + (action === 'left' ? pads - 1 : 1)) % pads
  }}>
  {#snippet over({ phase, last, payout })}
    <div class="pond" bind:clientWidth={width} bind:clientHeight={height} role="group" aria-label={t('Lily pads', '荷葉')}
      style:grid-template-columns={layout && `repeat(${layout.columns}, ${layout.width}px)`} style:grid-auto-rows={layout && layout.height + 'px'} style:padding={layout && `${layout.top}px 0 0 ${layout.left}px`}>
      {#if layout}
        {#each layout.spots as _, pad (pad)}
          <button aria-label={t('Pad ', '荷葉 ') + (pad + 1)} aria-pressed={bet.picks.includes(pad)} class={{ cursor: cursor === pad }}
            disabled={phase === 'playing' || !bet.picks.includes(pad) && bet.picks.length === most} onclick={() => toggle(pad)}></button>
        {/each}
      {/if}
    </div>
    {#if last && phase !== 'playing' && payout}<output>+{(payout / 100).toFixed(2)}</output>{/if}
  {/snippet}
  {#snippet panel(table)}
    <div class="row">
      <button disabled={table?.phase === 'playing'} onclick={scatter}>{t('Random', '隨機')}</button>
      <button disabled={table?.phase === 'playing' || !bet.picks.length} onclick={() => { bet.picks = [] }}>{t('Clear', '清空')}</button>
      <ol aria-label={t('What each number of hits pays', '中幾隻賠多少')}>
        {#each pays[bet.picks.length]! as pay, n (n)}
          {#if pay}<li class={{ now: n === found(table?.last) }}><span>{n}</span>{short(pay)}</li>{/if}
        {/each}
      </ol>
    </div>
  {/snippet}
  {#snippet help()}
    <ul>
      <li>{t(`Choose up to ${most} lily pads. Then ${flies} fireflies settle on ${flies} of the ${pads} pads. The more of yours light up, the more you get.`, `最多選 ${most} 片荷葉。接著 ${flies} 隻螢火蟲會停在 ${pads} 片裡的 ${flies} 片上，你選的亮越多，拿得越多。`)}</li>
      <li>{t('The numbers under the pond are the hits and what they pay per point staked.', '池子下面的數字，是亮幾片和每一點賠多少。')}</li>
      <li>{t('Every pad is equally likely. However many you choose, the return is between 98.8% and 99%.', '每片荷葉的機率都一樣。不管選幾片，平均都拿回 98.8% 到 99%。')}</li>
      <li>{t('Left and right move along the pads and F or Ⓧ chooses one. Up and down change the stake, Space or Ⓐ releases.', '左右鍵移動，F 或手把 X 選荷葉。上下鍵改下注，空白鍵或手把 A 放螢火蟲。')}</li>
    </ul>
  {/snippet}
</Table>

<style>
  :global(:root) { --ground:#10262a; --ink:#e9ead8; --focus:#e6c65c; --line:#e9ead840 }
  .pond { position:absolute; inset:0; display:grid; box-sizing:border-box }
  .pond button { min-width:0; min-height:0; padding:0; border-radius:50% }
  .pond button:disabled { opacity:1 }
  .cursor { box-shadow:0 0 0 2px var(--focus) inset }
  output { position:absolute; left:0; bottom:8px; padding:4px 14px; background:var(--ground); color:var(--focus); font-size:26px; font-weight:600; font-variant-numeric:tabular-nums; pointer-events:none }
  .row { display:flex; align-items:center; gap:8px }
  .row button { min-height:46px; padding:0 14px; border-radius:4px; box-shadow:0 0 0 1.5px var(--line) inset; font-size:17px; font-weight:600; white-space:nowrap }
  .row button:disabled { opacity:.35 }
  ol { flex:1; min-width:0; display:flex; justify-content:flex-end; gap:0 13px; margin:0; padding:0; list-style:none; font-size:17px; font-weight:600; font-variant-numeric:tabular-nums; line-height:1.2; text-align:center }
  li span { display:block; font-size:14px; font-weight:500; opacity:.65 }
  .now { color:var(--focus) }
  @media (orientation:landscape) and (max-height:560px) {
    .row { flex-wrap:wrap; gap:6px }
    .row button { flex:1; min-height:44px }
    ol { flex-basis:100%; order:-1; justify-content:space-between; gap:0 6px; font-size:15px }
  }
</style>
