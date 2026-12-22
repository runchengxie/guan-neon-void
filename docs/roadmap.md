# Game backlog

[简体中文](roadmap.zh-CN.md) · [Play](https://runchengxie.github.io/guan-neon-void/) · [Developer guide](development.md)

Reviewed against [2244587](https://github.com/runchengxie/guan-neon-void/commit/2244587b7ca146b714e2a9940032a968aa2b0691) on 2026-12-22. Feature work is paused. The checkboxes below track what is available on main. The local `feat/orbit-flight` draft is unmerged and has not passed an integrated playtest.

## Next playtest

- [ ] **Try the thrusters first.** In each fighter, brake from cruise, reverse, roll both ways and boost. Check that exhaust points against the intended thrust and that the controls still feel the same. The draft includes maneuvering jets, recoil, muzzle flashes and a misfiring engine below 30% hull. Check the particle budget during missile volleys.

## Other paused work

- [ ] **Chapter retries and boss practice.** Keep the existing wave-one retry. Test restarting the current chapter, unlocking practice on encounter and winning or losing without changing scores, unlocks or story progress. Verify the defeat tip and best streak on short screens.
- [ ] **Combat routes.** The draft places a different pickup in each sector during combat. Check that the approach clears asteroids and that Solo and training are unchanged. Compare a safe route with a risky detour before building more hazards.
- [ ] **Wingmate memory.** Test all three presets on a return to the last failed wave, a four-kill streak and a low-hull kill. Check that chatter leaves mission prompts visible and that play continues if storage fails. The draft adds gentle portrait motion. Blinking and lip sync remain ideas.
- [ ] **Camera and sky.** Try the draft cockpit view with V. Check aim, visibility and camera reset on retry. Compare the revised planet twilight and black hole lens on a real GPU, including a ship passing in front of the lens.

## Ideas to revisit after playtesting

- [ ] Try one environmental hazard before designing six. Candidates include station cover, drifting debris, electric tendrils, a gravity current, reflective shields and solar flares.
- [ ] Try a closer carrier pass with escorts. Check that the fleet stays outside the arena and leaves targets readable. Consider a station or distant fleet battle only if the scene still feels empty.
- [ ] Consider hull wear, shield fractures and detachable panels. Full destruction physics and a detailed cockpit interior can wait. For the recap, consider missile interceptions and the lowest hull at a kill.

## Maintenance

- [ ] Document a reproducible remote Linux test run with an isolated snapshot and cleanup. Retain hardware checks for GPU effects. Extend the 30-second soak across repeated bosses, sample memory and collect comparable frame-time and pool baselines before setting CI thresholds.
- [ ] Split regular enemy behavior from boss attacks when changing them. Keep pools and queries in `EnemyManager`. Profile allocations before splitting `Projectiles`. Consider a spatial index only if separation becomes a measured bottleneck.
- [ ] Extract player aim, damage and energy rules with boundary tests. Pass smaller snapshots to the HUD and reduce access to shared `ctx`. Evaluate incremental `checkJs` for scripts.
- [ ] Review preview deployments, rollback instructions and branch protection. Keep the two sites' different service capabilities documented.
- [ ] Revisit dialogue templates when adding chapters or bosses. Keep compressed portraits in the game and source art in private storage. Reconsider LFS or object storage only if archive growth warrants it.

## Already on main

- [x] Three fighters are available at zero score. Reward paints still require points. [Flight guide](flight.md)
- [x] Six selectable chapters have distinct scenery and optional intermission rings. They share the same combat boundary. [Level design](level-design.md)
- [x] Three wingmate presets share a memory in the Crew Room. The 13 characters have 52 expressions. [Portraits](portraits.md)
- [x] The carrier, planetary lighting and hardware Ultra lens already exist. Adaptive resolution and pixel limits are in place. [Performance results](swarm-experiment.md)
- [x] Both Pages builds, offline checks, Blender export and the 30-second soak are available. [Development](development.md) · [Testing](testing.md)
