<script lang="ts">
  import { home, t } from './locale'
</script>

<a href={home} target="_top" aria-label={t('All games', '所有遊戲')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7" /></svg></a>

<style>
  a { display:grid; place-items:center; flex:none; width:44px; height:48px; color:inherit; -webkit-tap-highlight-color:transparent }
  a:focus-visible { outline:2px solid; outline-offset:-4px }
  svg { width:24px; fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round }
</style>
