# Development

[简体中文](development.zh-CN.md) · [Quick start](../README.md) · [Swarm experiment](swarm-experiment.md)

The game runs in the browser. Vite compiles TypeScript and Three.js renders the battlefield. The three player hulls come from `src/models/airframes.ts`. `src/models/ships.ts` attaches weapons and engine effects. You can edit or run the game without Blender.

The tail view helps you tell the fighters apart. The Interceptor has two canted fins, the Striker has four engines below broad armored shoulders, and the Phantom has split tips that fold inward. Each model still uses one hull mesh and one outline batch. The silhouette test in `src/models/airframes.test.ts` compares their projected shapes from behind.

Portraits are WebP files in `public/avatars/`. The optional private `public/story` submodule contains archived artwork. Leave it uninitialized for normal builds.

## Source and tools

Start with `src/start.ts` and `src/main.ts`. Combat rules live in `src/combat/`, scenery in `src/world/` and interface code and styles in `src/ui/`. Unit tests sit beside their modules. Browser tests live in `tests/e2e/` and Cloudflare endpoints in `functions/`.

Run npm scripts from the project root. They select the Vite, Vitest and Playwright files under `configs/`. Specify the path when invoking a tool directly, for example `npx playwright test --config configs/playwright.config.js`.

`npm run format` formats the tool configs with Biome. Add a source path to format it too, for example `npm run format -- src/core/settings.ts`. `npm run lint` checks code and import order, with formatting enforced only for the tool configs. Editors can still use `.editorconfig` for document indentation and line endings.

## Optional particle experiment

Run `node scripts/webgpu-particles.mjs` with Playwright Chromium installed. The offline probe compares 60 integration steps for 6,000 particles with a CPU reference. A skip means the browser found no usable adapter. A pass checks position accuracy only. It does not measure speed or switch the game away from WebGL. On Windows the probe disables DXC for its own browser process.

## Export to Blender

After `npm ci`, choose a folder outside the checkout and run this from the project root.

```sh
npm run export:airframes -- ../neon-airframes
```

The command creates the folder if needed. It refuses to overwrite any of `interceptor.glb`, `striker.glb` or `phantom.glb`. In Blender, choose File → Import → glTF 2.0 and open one file. Switch to Material Preview to see the linear vertex colors without baked hangar lighting. The exported hull uses the Blender formation’s alloy settings (metalness 0.38, roughness 0.37).

Each hull keeps its game origin and uses one meter per game unit. In Blender the nose points along +Y and up is +Z. The separate outline mesh contains loose edges. Convert it to a curve and add bevel depth to render the lines. Weapons and engine effects are omitted. Export is one-way. Editing a GLB does not change the game.

To rebuild the editable formation, run the next command from the project root after exporting all three GLBs. It was tested with Blender 4.5.18 LTS. Use the path to your Blender executable if it is unavailable on your PATH.

```sh
blender --background --factory-startup --python-exit-code 1 --python scripts/build-fleet.py -- ../neon-airframes --render
```

The script writes `Neon-Fleet.blend` and a 1280 × 720 EEVEE preview, `Formation.png`, beside the GLBs. Omit `--render` to create just the scene. The script refuses to overwrite its outputs. The scene has one collection per ship. Hulls retain the source colors in `SourceRGB` and the studio finish in `Paint`. Panel seams and lights are editable curves. You can open the saved scene without the GLBs. The preview uses studio lights and will differ from the in-game view.

## Languages and local saves

`src/start.ts` loads the English catalog before importing `src/main.ts`. Keep matching keys and placeholders in `src/locales/en-US/` and `src/locales/zh-CN/`. Translate display text only. Ship IDs, saves and API fields are shared.

The menu switch reloads the page and stores `neonvoid.locale`. A `lang` query wins over the saved choice. Without either, a browser with an existing `neonvoid.meta` save opens in Chinese. Other new players and unknown locale codes use English. If a Chinese file fails to load, the game uses English for that visit and keeps the saved preference. If the English catalog cannot load, the startup screen offers a retry.

When the browser blocks storage access, the language switch uses the URL and game progress stays in memory until the page reloads. GitHub Pages and Cloudflare use separate browser storage. The service worker caches both catalogs on installation.

## Test a change

GitHub requires the `test` job in [CI](../.github/workflows/ci.yml) to pass against the latest `main` before merging. Run checks locally for early feedback. The project installs no Git hooks.

Run `npm run check` for Biome, Vitest, TypeScript and the production build. Run `npm run lint:complexity` separately. After building, `npm run check:size` checks compressed JS and CSS, excluding fonts and artwork.

Install Chromium with `npx playwright install chromium`. Run `npm run test:e2e` for browser tests or `npm run test:e2e:smoke` for the CI subset. The separate `npm run test:e2e:soak` runs a 30-second combat sample. Playwright uses SwiftShader by default. Set `NEON_VOID_TEST_GPU=1` for a local run with GPU acceleration requested. Chromium may still fall back to software.

On Windows, Playwright, the Pages check and the render benchmark simulate pointer lock to keep the desktop cursor free. Run the browser tests on Linux to check native pointer lock.

Open `/?autotest&metrics&wave=10` on the local server. Inspect `window.__NEON_VOID_TEST__.snapshot()` for frame times, pool misses and peak enemy separation checks. Use `?metrics` alone to collect statistics while flying manually.

For a graphics comparison, use the same viewport and GPU for each run. Open `/?autotest&e2e&metrics&wave=16` and check `window.__NEON_VOID_TEST__.snapshot().renderPixelRatio` during combat. Ultra and the white theme limit the size of the 3D canvas. After sustained slow frames the game can reduce the pixel ratio in 25% steps. Switch quality or theme to reset the adjustment.

| Rendering path | Starting pixel budget | Minimum budget |
| --- | ---: | ---: |
| White theme on a software renderer such as SwiftShader, any quality | 921,600 | 518,400 |
| White theme on hardware or Dark on Ultra | 4,096,000 | 1,440,000 |

On software renderers, the white theme draws at most one pixel per CSS pixel. Other paths keep their quality tier's ratio cap. On small viewports the minimum budget is limited to the CSS pixel count. The canvas keeps its aspect ratio. These limits do not resize the HUD.

Run `npm run build:pages`, then `node scripts/benchmark-render.mjs 1920 1080` to sample four combinations of theme and quality in fresh Chromium profiles on port 4197. Each sample starts at wave 16 and lasts ten seconds. The output reports the renderer, buffer dimensions, average frame rate and the last five seconds of frame pacing. These are browser animation intervals. Check the GPU name before comparing runs, as software rendering skips cinematic passes.

## Publish

A successful CI run on a push to main triggers two builds of the tested commit.

| Site | Command | Included services |
| --- | --- | --- |
| [GitHub Pages](https://runchengxie.github.io/guan-neon-void/) | `npm run build:pages` | Static game, local progress and offline assets. No score uploads or feedback. |
| Cloudflare Pages | `npm run build` | Leaderboard via a separate Worker. Feedback via a Pages Function with a KV binding. |

Run `node scripts/check-pages.mjs` after the static build to test an offline launch under the project path. Both builds write to `dist/`. Rebuild for the intended site before previewing. Routine development needs no Cloudflare credentials.

## Chapter images

Run `npm run render:chapters -- ../chapter-views` with Playwright Chromium installed. Use a new directory. The script opens a local Vite server on port 4269, renders six seeded camera views and checks their combined size. Set `NEON_VOID_TEST_GPU=1` for hardware effects when available. Software rendering omits the launch deck, carrier and distant dust lane. Compare the images before copying them to `public/chapters/`. GPU output can vary.

Chapters uses six 680 × 225 in-game views from `public/chapters/`. Match each filename to its chapter ID, such as `ch1.webp`. The static build copies this directory and the service worker precaches the images. The offline check decodes all six.

[Architecture](architecture.md) · [Test checklist](testing.md) · [Operations](maintenance.md) (in Chinese)
