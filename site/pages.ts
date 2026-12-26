import { address, games } from '../games/index.ts'

export const site = 'https://playground.islumina.org'

function page(lang: 'zh' | 'en', title: string, style: string, body: string, head = '') {
  const en = lang === 'en'
  const home = en ? '/en/' : '/'
  return `<!doctype html>
<html lang="${en ? 'en' : 'zh-Hant-TW'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${en ? 'Browser games made with the Islumina packages.' : '用 Islumina 套件製作的瀏覽器遊戲。'}">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#17302f" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/favicon.svg">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="${home}manifest.webmanifest">
<link rel="stylesheet" href="${style}">${head}
</head>
<body>
<header>
<a class="main-site" href="https://islumina.org${home}">← ${en ? 'Main site' : '官網'}</a>
<a class="home" href="${home}"><img src="/favicon.svg" alt="" width="28" height="28">Playground</a>
<a href="${en ? '/' : '/en/'}" lang="${en ? 'zh-TW' : 'en'}">${en ? '繁體中文' : 'English'}</a>
</header>
<main>
${body}
</main>
</body>
</html>
`
}

export function list(lang: 'zh' | 'en', style: string, posters: Readonly<Record<string, string>>) {
  const en = lang === 'en'
  return page(lang, 'Islumina Playground', style, `<h1 class="tiles-title">${en ? 'Games' : '遊戲'}</h1>
<div class="tiles">
${games.map((game, i) => `<a href="${address(game, lang)}"><span><img src="${posters[game.id]}" alt="" width="1280" height="720"${i > 3 ? ' loading="lazy"' : ''}></span>${game.title[lang]}</a>`).join('\n')}
</div>
<p class="install">${en ? '⋯ → Share → Add to Home Screen to play without the address bar.' : '⋯ → 分享 → 加入主畫面，玩的時候就沒有網址列。'}</p>
<a class="submit" href="https://github.com/islumina/.github/issues/new?template=showcase.yml">${en ? 'Submit a project' : '提交作品'}</a>
<a class="submit" href="https://islumina.org${en ? '/en/' : '/'}">${en ? 'Islumina main site' : 'Islumina 官網'}</a>`, `
<link rel="canonical" href="${site}${en ? '/en/' : '/'}">
<link rel="alternate" hreflang="zh-TW" href="${site}/">
<link rel="alternate" hreflang="en" href="${site}/en/">`)
}

export const missing = (style: string) => page('zh', '404 | Islumina Playground', style,
  '<h1>找不到這一頁</h1>\n<a href="/">遊戲</a>　<a href="/en/" lang="en">Games</a>')
