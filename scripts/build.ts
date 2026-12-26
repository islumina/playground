// npm run build           every game and the site, into dist/
// npm run build -- racer  only the named games, without the list page
import { createHash } from 'node:crypto'
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { build } from 'vite'
import { games } from '../games/index.ts'
import { list, missing, site } from '../site/pages.ts'

const wanted = process.argv.slice(2)
for (const id of wanted) if (!games.some(game => game.id === id)) throw Error(`${id}: not in games/index.ts`)
const built = wanted.length ? games.filter(({ id }) => wanted.includes(id)) : games

// One build for all, so the games share PixiJS instead of each carrying a copy.
await build({
  configFile: false,
  root: resolve('games'),
  base: './',
  logLevel: 'warn',
  cacheDir: resolve('artifacts/vite-build'),
  plugins: [svelte()],
  build: {
    outDir: resolve('dist'),
    emptyOutDir: true,
    assetsDir: '_assets',
    rolldownOptions: { input: built.map(({ id }) => resolve('games', id, 'index.html')) },
  },
})

for (const { id, title, summary } of built) {
  const file = resolve('dist', id, 'index.html')
  const html = readFileSync(file, 'utf8')
  if (!/<title>.*<\/title>/.test(html)) throw Error(`${id}: index.html has no title`)
  writeFileSync(file, html.replace(/<title>.*<\/title>/, () => [
    `<title>${title.zh} ${title.en} | Islumina</title>`,
    `<meta name="description" content="${summary.zh} ${summary.en}">`,
    `<link rel="canonical" href="${site}/${id}/">`,
    '<link rel="icon" href="/favicon.svg">',
    '<link rel="manifest" href="/manifest.webmanifest">',
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
  ].join('\n')))
  console.log(`dist/${id}/`)
}

if (!wanted.length) {
  cpSync('site/public', 'dist', { recursive: true })
  // The name changes with the content, so these files can be cached for a year.
  const asset = (source: string, name: string, type: string) => {
    if (!existsSync(source)) throw Error(`${source} is missing`)
    const data = readFileSync(source)
    const path = `/_assets/${name}.${createHash('sha256').update(data).digest('hex').slice(0, 8)}.${type}`
    writeFileSync(`dist${path}`, data)
    return path
  }
  const style = asset('site/style.css', 'style', 'css')
  const posters = Object.fromEntries(games.map(({ id }) => [id, asset(`games/${id}/poster.webp`, id, 'webp')]))
  writeFileSync('dist/index.html', list('zh', style, posters))
  writeFileSync('dist/en/index.html', list('en', style, posters))
  writeFileSync('dist/404.html', missing(style))
  const urls = ['/', '/en/', ...games.map(({ id }) => `/${id}/`)]
  writeFileSync('dist/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls.map(url => `<url><loc>${site}${url}</loc></url>`).join('') + '</urlset>\n')
  console.log('dist/')
}
