<script lang="ts">
  import Table from '../../src/table/Table.svelte'
  import type { State } from '../../src/table/table'
  import { t } from '../../src/ui/locale'
  import { marks, most, offer, rules, wins, type Move, type Round, type Side } from './rules'
  import { createView } from './view'

  const times = (hundredths: number) => (hundredths / 100).toFixed(2)
  const keep: Move = { type: 'keep' }
  const sides: Side[] = ['higher', 'lower']
  /** The price of a guess, and how many of the thirteen marks win it. */
  function priced(table: State<Round> | undefined, side: Side) {
    const pays = table?.phase === 'playing' && offer(table.last!, side)
    return pays ? { pays, n: wins(table!.last!.cards.at(-1)!, side) } : null
  }
  function name(side: Side, card: number | undefined) {
    if (side === 'higher') return card === 1 ? t('Higher', '更高') : t('Higher or same', '更高或一樣')
    return card === marks ? t('Lower', '更低') : t('Lower or same', '更低或一樣')
  }
</script>

<Table title={t('Tide marks', '潮汐牌')} ground={0xcfab7d} {rules} bet={{}} turns {createView}
  clips={{
    slip: [{ frequency: 2100, glide: 700, duration: .1, gain: .1, noise: 1, attack: .004, release: .08 }],
    hit: [{ frequency: 2100, glide: 700, duration: .1, gain: .1, noise: 1, attack: .004, release: .08 }, { frequency: 660, start: .16, duration: .3, gain: .1, harmonics: [1, .3, .1], release: .25 }],
    win: [523, 659, 784].map((frequency, i) => ({ frequency, start: i * .09, duration: .6, gain: .11, harmonics: [1, .3, .12], release: .5 })),
    miss: [{ frequency: 2100, glide: 700, duration: .1, gain: .1, noise: 1, attack: .004, release: .08 }, { frequency: 300, glide: 180, start: .16, duration: .4, gain: .14, noise: .25, release: .3 }],
  }}
  sound={cue => cue === 'play' ? 'slip' : cue === 'move' ? 'hit' : cue === 'win' ? 'win' : cue === 'refill' ? null : 'miss'}
  go={table => table?.phase === 'playing'
    ? table.last!.pays ? { label: t('Take ', '收下 ') + (table.stake * table.last!.pays / 100).toFixed(2), move: keep } : { label: t('Higher or lower?', '更高還是更低？') }
    : { label: t('Deal', '發牌') }}
  mark={({ pays, end }) => end === 'kept' ? times(pays) : '0'}
  aim={(action, send, { phase }) => {
    if (phase === 'playing' && action !== 'swap') send({ type: 'guess', side: action === 'up' || action === 'right' ? 'higher' : 'lower' })
  }}>
  {#snippet over({ phase, last, payout })}
    {#if last && phase !== 'playing'}
      <output class={{ won: payout }}>{payout ? '+' + (payout / 100).toFixed(2) : t('Missed', '猜錯了')}</output>
    {/if}
  {/snippet}
  {#snippet panel(table, send)}
    <div class="sides">
      {#each sides as side (side)}
        {@render choice(side, priced(table, side), table?.phase === 'playing' ? table.last!.cards.at(-1) : undefined, () => send({ type: 'guess', side }))}
      {/each}
    </div>
  {/snippet}
  {#snippet help()}
    <ul>
      <li>{t('Say whether the next slip will be higher or lower. Each right guess raises what you hold. Take it whenever you like; one wrong guess loses it.', '猜下一張會更高還是更低。每猜對一次，手上的倍數就往上加。隨時可以收下，猜錯一次就全沒了。')}</li>
      <li>{t('There are 13 marks, all equally likely every time. The same mark counts as right, except below 1 and above 13, where it would always be.', '一共 13 種潮位，每次出現的機率都一樣。開出一樣的也算對，只有 1 猜更高、13 猜更低時不算。')}</li>
      <li>{t(`The multiplier is 0.99 ÷ the chance of all your guesses together, so each round returns 98% to 99%. A round has at most ${most} guesses, and none that would pass 1000×.`, `倍數是 0.99 ÷ 這一串全部猜對的機率，所以平均拿回 98% 到 99%。一局最多猜 ${most} 次，會超過 1000 倍的那一邊不能選。`)}</li>
      <li>{t('Swipe or press ↑ for higher, ↓ for lower, Space or Ⓐ deals and takes. Between rounds, up and down change the stake.', '滑動或按方向鍵，上猜更高、下猜更低，空白鍵或手把 A 發牌和收下。還沒發牌時，上下鍵改下注。')}</li>
    </ul>
  {/snippet}
</Table>

{#snippet choice(side: Side, now: ReturnType<typeof priced>, card: number | undefined, press: () => void)}
  <button disabled={!now} onclick={press}>
    {name(side, card)}
    <span>{now ? `${times(now.pays)}× · ${now.n}/${marks}` : ' '}</span>
  </button>
{/snippet}

<style>
  :global(:root) { --ground:#efe6d6; --ink:#23404d; --focus:#a4431f; --line:#23404d45 }
  output { position:absolute; left:0; bottom:8px; padding:4px 14px; background:var(--ground); font-size:24px; font-weight:600; font-variant-numeric:tabular-nums; pointer-events:none }
  .won { color:var(--focus) }
  .sides { display:grid; grid-template-columns:1fr 1fr; gap:10px }
  .sides button { min-height:62px; border-radius:4px; box-shadow:0 0 0 1.5px var(--ink) inset; font-size:20px; font-weight:600; line-height:1.15 }
  .sides button:disabled { box-shadow:0 0 0 1.5px var(--line) inset; opacity:.45 }
  span { display:block; min-height:19px; font-size:16px; font-weight:500; font-variant-numeric:tabular-nums }
  @media (max-height:700px) { .sides button { min-height:52px; font-size:18px } }
  @media (orientation:landscape) and (max-height:560px) { .sides { gap:6px } .sides button { font-size:16px; padding:0 4px } span { font-size:14px } }
</style>
