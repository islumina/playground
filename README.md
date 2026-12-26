# Islumina Playground

Browser games made with the [Islumina](https://islumina.org) packages, at [playground.islumina.org](https://playground.islumina.org). Everything is drawn or synthesised in code.

| Game | Folder |
| --- | --- |
| Cinder Coast 賽車 | `games/racer` |
| Lamplight 潛行 | `games/heist` |
| Briar Watch 塔防 | `games/tower` |
| Tidemill 工坊 | `games/factory` |
| Sky Post 平台 | `games/platformer` |
| Sunset Press 節奏 | `games/rhythm` |
| Sokoban 倉庫番 | `games/sokoban` |

Each game is one folder and builds on its own. `src/` holds what they share: input, audio, stage, language and replay. `site/` holds the list page.

```sh
npm ci
npm run dev             # play from source
npm run build           # every game and the site, into dist/
npm run build -- racer  # one game
npm run check           # types
npm test                # unit tests
npx playwright install chromium
npm run test:site       # the built site
npm run test:e2e        # every game in a browser, about five minutes with a GPU
```

## Adding a game

1. Make `games/<id>/` with an `index.html` and a 16:9 `poster.webp`. `src/README.md` explains the shared code.
2. Add it to `games/index.ts`. A folder that is not listed there is not published.
3. Run `npm run build && npm run test:site`.

## Deployment

Cloudflare Workers Builds deploys `main`, using `wrangler.toml`.

## Licence

MIT. The Archivo font in `site/public/fonts` is under the SIL Open Font License, see `archivo-OFL.txt`.
