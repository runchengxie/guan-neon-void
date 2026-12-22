# Development

[简体中文](development.zh-CN.md) · [Quick start](../README.md)

The game runs in the browser. Vite compiles TypeScript and Three.js renders the battlefield. Ships are built in code in `src/ships.ts`. Portraits are WebP files in `public/avatars/`. The optional private `public/story` submodule contains archived artwork. Leave it uninitialized for normal builds.

## Test a change

Run `npm run check` for Biome, Vitest, TypeScript and the production build. Run `npm run lint:complexity` separately. After building, `npm run check:size` checks compressed JS and CSS, excluding fonts and artwork.

Install Chromium with `npx playwright install chromium`. Run `npm run test:e2e` for browser tests or `npm run test:e2e:smoke` for the CI subset. The separate `npm run test:e2e:soak` runs a 30-second combat sample. Playwright uses SwiftShader, so the result does not measure hardware GPU speed.

Open `/?autotest&metrics&wave=10` on the local server. Inspect `window.__NEON_VOID_TEST__.snapshot()` for frame times, pool misses and peak enemy separation checks. Use `?metrics` alone to collect statistics while flying manually.

## Publish

A successful CI run on a push to main triggers two builds of the tested commit.

| Site | Command | Included services |
| --- | --- | --- |
| [GitHub Pages](https://runchengxie.github.io/guan-neon-void/) | `npm run build:pages` | Static game, local progress and offline assets. No score uploads or feedback. |
| Cloudflare Pages | `npm run build` | Leaderboard via a separate Worker. Feedback via a Pages Function with a KV binding. |

Run `node scripts/check-pages.mjs` after the static build to test an offline launch under the project path. Both builds write to `dist/`. Rebuild for the intended site before previewing. Routine development needs no Cloudflare credentials.

[Architecture](architecture.md) · [Test checklist](testing.md) · [Operations](maintenance.md) (in Chinese)
