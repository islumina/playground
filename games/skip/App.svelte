<script lang="ts">
  import Table from '../../src/table/Table.svelte'
  import { t } from '../../src/ui/locale'
  import { passed } from './path'
  import { chance, rules, targets, type Bet, type Move } from './rules'
  import { createView } from './view'

  const times = (hundredths: number) => (hundredths / 100).toFixed(2)
  let level = $state(targets.indexOf(200))
  /** Share of the way the stone has flown, while it flies. */
  let at = $state<number | null>(null)
  const bet: Bet = $derived({ target: targets[level]! })
  const land: Move = { type: 'land' }
  const change = (by: number) => { level = Math.min(targets.length - 1, Math.max(0, level + by)) }
</script>

<Table title={t('Stone skipping', '打水漂')} ground={0xb9c3c8} {rules} {bet} createView={(app, play) => createView(app, play, to => { at = to })}
  clips={{
    skip: [{ frequency: 900, glide: 420, duration: .09, gain: .16, noise: .75, attack: .002, release: .07 }],
    sink: [{ frequency: 420, glide: 90, duration: .32, gain: .28, noise: .45, attack: .003, release: .25 }],
    win: [587, 880].map((frequency, i) => ({ frequency, start: .12 + i * .1, duration: .6, gain: .12, harmonics: [1, .3, .12], release: .5 })),
  }}
  sound={cue => cue === 'win' ? 'win' : null}
  go={table => ({ label: t('Throw', '丟出去'), move: table?.phase === 'playing' ? land : null })}
  mark={({ reach }) => times(reach)}
  aim={(action, _send, { phase }) => { if (phase !== 'playing' && (action === 'left' || action === 'right')) change(action === 'left' ? -1 : 1) }}>
  {#snippet over({ phase, last, payout })}
    {#if last}
      <output class={{ won: payout }}>
        {times(phase === 'playing' ? Math.min(last.reach, passed(at ?? 0)) : last.reach)}×
        <small>{phase === 'playing' ? ' ' : payout ? '+' + (payout / 100).toFixed(2) : t('Too short', '不夠遠')}</small>
      </output>
    {/if}
  {/snippet}
  {#snippet panel(table)}
    <div class="target" role="group" aria-label={t('Target', '目標')}>
      <button aria-label={t('Nearer', '近一點')} disabled={table?.phase === 'playing' || level === 0} onclick={() => change(-1)}>−</button>
      <p aria-live="polite"><strong>{times(bet.target)}×</strong><span>{(chance(bet.target) * 100).toFixed(2)}%</span></p>
      <button aria-label={t('Further', '遠一點')} disabled={table?.phase === 'playing' || level === targets.length - 1} onclick={() => change(1)}>+</button>
    </div>
  {/snippet}
  {#snippet help()}
    <ul>
      <li>{t('Choose how far the stone should go and throw. If it gets there, you receive your stake times that distance, however much further it goes.', '先選石頭要跳多遠，再丟出去。跳到了，就拿到下注乘上那個倍數，跳得更遠也一樣。')}</li>
      <li>{t('It reaches x with a chance of 99% ÷ x, so every target returns 99%. About two throws in a hundred sink at once.', '跳到 x 倍的機率是 99% ÷ x，所以選哪個目標，平均都拿回 99%。每一百次大約有兩次一碰水就沉。')}</li>
      <li>{t('The throw is decided as it leaves your hand. Press again to see the end at once.', '出手時結果就定了。飛的時候再按一次，可以直接看結果。')}</li>
      <li>{t('Left and right move the target, up and down change the stake, Space or Ⓐ throws.', '左右鍵選目標，上下鍵改下注，空白鍵或手把 A 丟出去。')}</li>
    </ul>
  {/snippet}
</Table>

<style>
  :global(:root) { --ground:#e8ebea; --ink:#22323c; --focus:#a83a26; --line:#22323c40 }
  output { position:absolute; left:0; right:0; top:5%; text-align:center; font-size:min(76px,17vmin); line-height:1; font-weight:600; font-variant-numeric:tabular-nums; color:#22323c; pointer-events:none }
  small { display:block; margin-top:4px; min-height:24px; font-size:21px; font-weight:500 }
  .won { color:#8f2c1b }
  .target { display:grid; grid-template-columns:54px 1fr 54px; align-items:center; border-radius:4px; box-shadow:0 0 0 1.5px var(--line) inset }
  .target button { min-height:52px; font-size:26px; font-weight:600 }
  .target button:disabled { opacity:.3 }
  p { display:flex; align-items:baseline; justify-content:center; gap:14px; font-variant-numeric:tabular-nums }
  strong { font-size:28px; font-weight:600 }
  p span { min-width:58px; opacity:.75 }
  @media (max-height:700px) { .target button { min-height:46px } }
</style>
