<script lang="ts">
  const { name }: { name: 'sound' | 'muted' | 'help' | 'close' | 'undo' | 'flag' | 'new' } = $props()
  const paths = {
    sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.5 4.5 0 0 1 0 6m2.5-8.5a8 8 0 0 1 0 11',
    muted: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zm12 0 5 5m0-5-5 5',
    help: 'M9 9.2a3 3 0 1 1 4.4 2.6c-.9.5-1.4 1.1-1.4 2.2m0 3v.1',
    close: 'm6 6 12 12M18 6 6 18',
    undo: 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10H9',
    flag: 'M6 21V4m0 0h11l-3 4 3 4H6',
    new: 'M19 12a7 7 0 1 1-2-5m2-3v4h-4',
  }
</script>

<svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>
