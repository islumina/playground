import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

const pages = readdirSync('games', { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .flatMap(({ name }) => readdirSync(resolve('games', name))
    .filter(file => file.endsWith('.html')).map(file => resolve('games', name, file)))

export default defineConfig({
  plugins: [svelte()],
  cacheDir: 'artifacts/vite',
  build: { outDir: 'artifacts/test', rolldownOptions: { input: [resolve('index.html'), ...pages] } },
  // The slowest test takes 2 s alone and much longer on a busy machine.
  test: { include: ['src/**/*.test.ts', 'games/**/*.test.ts'], testTimeout: 60_000 },
})
