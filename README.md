# Islumina Playground

Browser games made with the [Islumina](https://islumina.org) packages, at [playground.islumina.org](https://playground.islumina.org). Sound is synthesised in code.

| Game | Folder |
| --- | --- |
| Cinder Coast 賽車 | `games/racer` |
| Lamplight 潛行 | `games/heist` |
| Briar Watch 塔防 | `games/tower` |
| Tidemill 工坊 | `games/factory` |
| Sky Post 平台 | `games/platformer` |
| Sunset Press 節奏 | `games/rhythm` |
| Sokoban 倉庫番 | `games/sokoban` |
| Snake 貪食蛇 | `games/snake` |
| No-guess mines 踩地雷 | `games/mines` |
| Mining season 採礦季 | `games/mining` |
| Fair dice 先手骰工坊 | `games/dicesmith` |
| Dice 擲骰 | `games/dice` |
| Kite 放風箏 | `games/kite` |
| Stone skipping 打水漂 | `games/skip` |
| Tide marks 潮汐牌 | `games/tide` |
| Weather wheel 天氣轉盤 | `games/weather` |
| Firefly pond 螢火池 | `games/fireflies` |
| Wood Kiln 柴窯, Orchard 果園, Snow Fox 雪狐 | `games/slots` |

Dice, the slot games, Kite, Stone skipping, Tide marks, Weather wheel and Firefly pond use virtual points only. They have no cash value and nothing can be bought. The slot games return 99%, worked out in `games/slots/math`. Dice returns 98.28% to 99%, depending on the line, because its pays round down to 0.01 (`games/dice/rules.ts`). The other five return 98% to 99%, worked out in the `rules.ts` of each and checked by its tests.

Each folder under `games/` builds on its own. `src/` holds what they share: input, audio, stage, language, replay and the table of virtual points. `site/` holds the list page.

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
2. Add it to `games/index.ts`. Games that share a folder give it as `folder` and name their pictures `poster-<id>.webp`. A folder that is not listed there is not published.
3. Run `npm run build && npm run test:site`.

## Deployment

Cloudflare Workers Builds deploys `main`, using `wrangler.toml`.

## Licence

MIT. The Archivo font in `site/public/fonts` is under the SIL Open Font License, see `archivo-OFL.txt`; Forum and Barlow Semi Condensed come from npm under the same licence.

The pictures of the slot games and the backdrops of Kite, Stone skipping, Tide marks, Weather wheel and Firefly pond were generated with SDXL from text prompts. All other pictures are drawn in code or path traced from formulas.
