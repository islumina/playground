<script lang="ts">
  import type { Snippet } from 'svelte'
  import { home, t } from './locale'
  let { title, muted, toggle, children }: {
    title: string, muted: boolean, toggle: () => void, children: Snippet
  } = $props()
</script>

<header>
  <a href={home} target="_top">‹ {t('Games','遊戲')}</a>
  <h1>{title}</h1>
  <button aria-label={t('Mute','靜音')} aria-pressed={muted} onclick={toggle}>{muted ? t('Sound off','聲音關') : t('Sound on','聲音開')}</button>
</header>
{@render children()}

<style>
  :global(html:lang(zh) :is(h1,h2,h3,strong)) { letter-spacing:0 }
  header { display:flex; align-items:center; justify-content:space-between; height:56px; gap:8px }
  h1 { margin:0; font-size:1.15rem }
  a { color:inherit; text-decoration:none }
  button { font:inherit; color:inherit; background:none; border:1px solid currentColor; border-radius:2em; padding:8px 12px }
  :global(body) {
    --room:calc(100dvh - 56px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
    box-sizing:border-box;
    padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)
  }
  a,button { display:flex; align-items:center; min-height:44px }
  @media(max-width:400px) { header { font-size:14px } h1 { font-size:1rem } }
</style>
