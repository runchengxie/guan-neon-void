# The xQc-style swarm experiment

[简体中文](swarm-experiment.zh-CN.md) · [Development](development.md) · [Flight build](https://github.com/runchengxie/guan-neon-void/releases/tag/flight-2026.12.22)

21–22 December 2026 · [Changes from `3243aa4` to `4ee184e`](https://github.com/runchengxie/guan-neon-void/compare/3243aa4...4ee184e)

Parallel work was most useful when each agent could show a result independently. One agent could check whether a face was recognizable on a small radio card while another agent measured frame times. Integration took more work when several branches changed the same flight controls. For the next run, keep one person or agent responsible for the shared input and rendering code.

## What the prompts changed

The project owner called this an xQc-style experiment. The short prompts below came from this session. The name describes how the owner wanted us to work.

> swarm it，搞一大堆subagent一起干活
>
> zerg it

The request was to put several subagents to work in parallel.

The owner gave the team discretion over routine decisions, asked to keep a playable version online and continued to steer the work through playtesting. At peak, one lead coordinated three other agents. We split independent changes across Git worktrees and brought each branch up to date with main before merging.

One follow-up narrowed the problem considerably.

> 只有极高才卡，而且会变得很卡

The player reported severe stuttering only on Ultra. That observation gave us a comparison to run on the same machine. We checked the full-screen rendering passes and found an eight-sample render target on Ultra. The graphics changes reduced that workload and added a resolution budget. The short prompts alone did not specify any of those decisions.

## What shipped

The 20 merged pull requests (#66 through #85) cover the whole development session, including work before the explicit swarm request. These are examples a player can check.

| Try this | What changed | Review |
| --- | --- | --- |
| Open the Hangar with a new save | Try three different hulls at zero points. Reward paints still use score. | [#77](https://github.com/runchengxie/guan-neon-void/pull/77), [#81](https://github.com/runchengxie/guan-neon-void/pull/81) |
| Visit the Crew Room, then launch Story | The crew wear everyday clothes. Radio portraits stay clear of touch controls. | [#78](https://github.com/runchengxie/guan-neon-void/pull/78), [#83](https://github.com/runchengxie/guan-neon-void/pull/83) |
| Fly through both beacon rings between waves | Collect a message for each chapter. The six sectors share a flight arena but have different landmarks. | [#75](https://github.com/runchengxie/guan-neon-void/pull/75), [#85](https://github.com/runchengxie/guan-neon-void/pull/85) |
| Hold D, tap or hold F in Story and switch weapons | Visible banking, a wingmate picker on hold and distinct weapon trails make inputs easier to read. | [#79](https://github.com/runchengxie/guan-neon-void/pull/79), [#82](https://github.com/runchengxie/guan-neon-void/pull/82) |
| Switch languages on the main menu | English and Simplified Chinese work offline after the service worker installs. | [#84](https://github.com/runchengxie/guan-neon-void/pull/84) |

## What needed a second pass

- The English menu fit at 320 pixels, but opening settings pushed Salvage off screen. Testing each tab uncovered a second bug. The jet intensity control was a text field. The [regression test](../tests/e2e/language.spec.js) now moves the slider to 95% and checks it again after changing languages.
- On a slow software renderer, chapter two could initially show chapter one. [The chapter test](../tests/e2e/chapter-select.spec.js) now checks the sector at the instant the player starts. The game sets the scene before the first frame.
- Browser tests could capture the developer's mouse. [#76](https://github.com/runchengxie/guan-neon-void/pull/76) isolated pointer capture in Windows tests. Linux still exercised native pointer lock. The final tree passed 414 unit tests, 46 Windows browser cases and a separate 30-second stability check. Linux passed the unit suite and 10 targeted browser cases.

## Where to run tests next time

Run routine checks and headless browser tests on Linux. Use an isolated display there for native pointer lock. Keep a short Windows check for changes to graphics or input, using the target GPU and simulated pointer lock during automated runs. A passing Linux run cannot establish the frame rate on the Windows machine. Compare renderers and buffer sizes before comparing frame rates.

## What we measured

[Ultra rendering](https://github.com/runchengxie/guan-neon-void/pull/68) and [software ink](https://github.com/runchengxie/guan-neon-void/pull/70) were separate changes. An early eight-second sample at 1280 × 720 averaged 12 FPS on Dark Ultra and 13 FPS on White Ultra. The release measurements below used Chromium on Intel Iris Xe with Direct3D 11, wave 16 and one ten-second sample per setting.

| Viewport | Dark High | Dark Ultra | White High | White Ultra |
| --- | ---: | ---: | ---: | ---: |
| 1280 × 720 | 60 FPS | 58 FPS | 60 FPS | 58 FPS |
| 2560 × 1440 | 58 FPS | 55 FPS | 55 FPS | 54 FPS |

At 2560 × 1440 both Ultra runs ended at an internal resolution of 2023 × 1138. The samples used different durations and the game changed between runs. They describe performance on one GPU. They cannot isolate the effect of a prompt.

To repeat the release measurement, use a fresh checkout of `flight-2026.12.22` with [Node.js and Playwright](development.md). Check the reported GPU and final buffer size.

```sh
npm ci
npx playwright install chromium
npm run build:pages
node scripts/benchmark-render.mjs 1280 720
node scripts/benchmark-render.mjs 2560 1440
```

## A prompt for the next run

This is a proposed prompt based on the review.

> Keep the current build playable. Give each agent an independent task with a way to demonstrate the result. Assign one owner to shared input and rendering code. Reproduce player reports before fixing them. Test the combined version on desktop and touch. Once the agreed checks pass, stop adding features and record what shipped and what remains uncertain.

We had no single-agent control run, token ledger or player retention data. To compare development cost next time, start both attempts at the same commit with the same task, tests and time limit. Record tokens and time spent fixing integration issues separately.
