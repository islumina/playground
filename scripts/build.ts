// npm run build           every game and the site, into dist/
// npm run build -- racer  only the named games, without the list page
import { createHash } from 'node:crypto'
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { build } from 'vite'
import { games, poster } from '../games/index.ts'
import { list, missing, site } from '../site/pages.ts'

const wanted = process.argv.slice(2)
const folders = [...new Set(games.map(({ id, folder }) => folder ?? id))]
for (const folder of wanted) if (!folders.includes(folder)) throw Error(`${folder}: not in games/index.ts`)
const built = wanted.length ? wanted : folders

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
    rolldownOptions: { input: built.map(folder => resolve('games', folder, 'index.html')) },
  },
})

for (const folder of built) {
  const inside = games.filter(({ id, folder: shared }) => (shared ?? id) === folder)
  const name = inside.map(({ title }) => `${title.zh} ${title.en}`).join('、')
  const { summary } = inside[0]!
  const file = resolve('dist', folder, 'index.html')
  const html = readFileSync(file, 'utf8')
  if (!/<title>.*<\/title>/.test(html)) throw Error(`${folder}: index.html has no title`)
  // The title and description start in Chinese. The page sets its own language when it runs.
  writeFileSync(file, html.replace('<html lang="en">', '<html lang="zh-Hant-TW">').replace(/<title>.*<\/title>/, () => [
    `<title>${name} | Islumina</title>`,
    `<meta name="description" content="${summary.zh} ${summary.en}">`,
    `<link rel="canonical" href="${site}/${folder}/">`,
    '<link rel="icon" href="/favicon.svg">',
    '<link rel="manifest" href="/manifest.webmanifest">',
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
  ].join('\n')))
  console.log(`dist/${folder}/`)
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
  const posters = Object.fromEntries(games.map(game => [game.id, asset(poster(game), game.id, 'webp')]))
  writeFileSync('dist/index.html', list('zh', style, posters))
  writeFileSync('dist/en/index.html', list('en', style, posters))
  writeFileSync('dist/404.html', missing(style))
  const urls = ['/', '/en/', ...folders.map(folder => `/${folder}/`)]
  writeFileSync('dist/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls.map(url => `<url><loc>${site}${url}</loc></url>`).join('') + '</urlset>\n')
  console.log('dist/')
}
