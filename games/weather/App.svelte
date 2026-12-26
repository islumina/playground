<script lang="ts">
  import Table from '../../src/table/Table.svelte'
  import { t } from '../../src/ui/locale'
  import { fields, kinds, rim, rules, type Bet, type Move } from './rules'
  import { colours, inks, signs } from './signs'
  import { createView } from './view'

  const times = (hundredths: number) => (hundredths / 100).toFixed(2)
  const names = [t('Sun', '晴'), t('Cloud', '陰'), t('Rain', '雨'), t('Wind', '風'), t('Snow', '雪')]
  const land: Move = { type: 'land' }
  let bet = $state<Bet>({ pick: 0 })
</script>

<Table title={t('Weather wheel', '天氣轉盤')} ground={0xcdbb98} {rules} {bet} {createView}
  clips={{
    tick: [{ frequency: 1900, glide: 900, duration: .022, gain: .2, noise: .35, attack: .001, release: .018 }],
    win: [440, 660, 880].map((frequency, i) => ({ frequency, start: i * .09, duration: .6, gain: .11, harmonics: [1, .3, .12], release: .5 })),
  }}
  sound={cue => cue === 'win' ? 'win' : null}
  go={table => ({ label: t('Spin', '轉'), move: table?.phase === 'playing' ? land : null })}
  mark={({ stop }) => names[rim[stop]!]!}
  aim={(action, _send, { phase }) => {
    if (phase !== 'playing' && (action === 'left' || action === 'right')) bet.pick = (bet.pick + (action === 'left' ? kinds.length - 1 : 1)) % kinds.length
  }}>
  {#snippet over({ phase, last, payout })}
    {#if last && phase !== 'playing'}
      <output class={{ won: payout }}>{names[rim[last.stop]!]}{payout ? ' +' + (payout / 100).toFixed(2) : ''}</output>
    {/if}
  {/snippet}
  {#snippet panel(table)}
    <div class="kinds" role="group" aria-label={t('Weather', '天氣')}>
      {#each kinds as { pays }, i (i)}
        <button aria-label="{names[i]} {times(pays)}×" aria-pressed={bet.pick === i} disabled={table?.phase === 'playing'} onclick={() => { bet.pick = i }}>
          <svg viewBox="-50 -50 100 100" aria-hidden="true" style:background={colours[i]} style:color={inks[i]}>
            <path d={signs[i]!.path} fill={signs[i]!.fill ? 'currentColor' : 'none'} stroke={signs[i]!.fill ? 'none' : 'currentColor'} stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          {times(pays)}
        </button>
      {/each}
    </div>
  {/snippet}
  {#snippet help()}
    <ul>
      <li>{t('Choose a weather and spin. If the wheel stops on it, you get your stake times its number.', '選一種天氣再轉。停在你選的天氣，就拿到下注乘上它的倍數。')}</li>
      <li>{t(`All ${fields} fields are equally likely: `, `${fields} 格機率都一樣：`)}{kinds.map(({ count }, i) => names[i] + ' ' + count).join(t(', ', '、'))}{t('.', '。')}</li>
      <li>{t('Each pays 0.99 × 40 ÷ its fields, so every choice returns exactly 99%.', '倍數是 0.99 × 40 ÷ 格數，所以選哪一種，平均都剛好拿回 99%。')}</li>
      <li>{t('Left and right choose, up and down change the stake, Space or Ⓐ spins. Press again to see the end at once.', '左右鍵選天氣，上下鍵改下注，空白鍵或手把 A 轉。轉的時候再按一次，可以直接看結果。')}</li>
    </ul>
  {/snippet}
</Table>

<style>
  :global(:root) { --ground:#efe9dc; --ink:#33261a; --focus:#8d3023; --line:#33261a40 }
  output { position:absolute; left:0; bottom:8px; padding:4px 14px; background:var(--ground); font-size:22px; font-weight:600; font-variant-numeric:tabular-nums; pointer-events:none }
  .won { color:var(--focus) }
  .kinds { display:grid; grid-template-columns:repeat(5,1fr); gap:6px }
  .kinds button { min-width:0; min-height:74px; padding:0; border-radius:4px; font-size:17px; font-weight:600; font-variant-numeric:tabular-nums; line-height:1.2 }
  .kinds button[aria-pressed=true] { box-shadow:0 0 0 2.5px var(--focus) inset }
  .kinds button:disabled:not([aria-pressed=true]) { opacity:.45 }
  svg { display:block; width:40px; height:40px; margin:0 auto 3px; border-radius:50% }
  @media (max-height:700px) {
    .kinds button { min-height:60px }
    svg { width:30px; height:30px }
  }
  @media (orientation:landscape) and (max-height:560px) {
    .kinds { gap:3px }
    .kinds button { font-size:15px }
  }
</style>
