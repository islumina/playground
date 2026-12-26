<script lang="ts">
  import Table from '../../src/table/Table.svelte'
  import { t } from '../../src/ui/locale'
  import { least, rules, type Move } from './rules'
  import { createView } from './view'

  const times = (hundredths: number) => (hundredths / 100).toFixed(2)
  const home: Move = { type: 'home' }
</script>

<Table title={t('Kite', '放風箏')} ground={0x9dbdd6} {rules} bet={{}} tick={{ type: 'tick' }} {createView}
  clips={{
    up: [{ frequency: 240, glide: 420, duration: .5, gain: .1, noise: .8, attack: .12, release: .3 }],
    home: [523, 784].map((frequency, i) => ({ frequency, start: i * .1, duration: .6, gain: .12, harmonics: [1, .3, .12], release: .5 })),
    snap: [{ frequency: 1500, glide: 300, duration: .07, gain: .3, noise: .6, attack: .001, release: .06 }, { frequency: 330, glide: 130, start: .06, duration: .7, gain: .12, noise: .3, release: .5 }],
  }}
  sound={cue => cue === 'play' ? 'up' : cue === 'win' ? 'home' : cue === 'lose' || cue === 'broke' ? 'snap' : null}
  go={table => table?.phase === 'playing'
    ? { label: t('Bring it in', '收線'), move: table.last!.height >= least ? home : null }
    : { label: t('Let it fly', '放飛') }}
  mark={({ height }) => times(height)}>
  {#snippet over({ phase, last, payout, stake })}
    {#if last}
      <output class={{ won: payout, lost: phase !== 'playing' && !payout }}>
        {times(last.height)}×
        <small>{phase === 'playing' ? t('worth ', '現在值 ') + (stake * last.height / 100).toFixed(2)
          : payout ? '+' + (payout / 100).toFixed(2) : t('The line snapped', '線斷了')}</small>
      </output>
    {/if}
  {/snippet}
  {#snippet help()}
    <ul>
      <li>{t('The kite climbs, and with it the multiplier. Bring it in while the line holds and you get your stake times the height.', '風箏越高，倍數越大。趁線還沒斷時收線，就拿到下注乘上當時的倍數。')}</li>
      <li>{t('The line can snap at any height, about twice in a hundred flights before you could bring it in at all. Then the stake is lost.', '線在任何高度都可能斷，每一百次大約有兩次一起飛就斷，來不及收。斷了，這次的下注就沒了。')}</li>
      <li>{t('It reaches a height of x with a chance of 99% ÷ x, so the return is 99% wherever you stop. At 1000× it comes in by itself.', '飛到 x 倍的機率是 99% ÷ x，所以不管在哪裡收，平均都拿回 99%。到 1000 倍會自動收線。')}</li>
      <li>{t('Space or Ⓐ flies and brings it in. Up and down change the stake.', '空白鍵或手把 A 放飛和收線，上下鍵改下注。')}</li>
    </ul>
  {/snippet}
</Table>

<style>
  :global(:root) { --ground:#eef0ea; --ink:#22303a; --focus:#b2382b; --line:#22303a40 }
  output { position:absolute; left:0; right:0; top:5%; text-align:center; font-size:min(76px,17vmin); line-height:1; font-weight:600; font-variant-numeric:tabular-nums; color:#22303a; pointer-events:none }
  small { display:block; margin-top:4px; font-size:21px; font-weight:500 }
  .won { color:#8f2318 }
  .lost { color:#22303ab0 }
</style>
