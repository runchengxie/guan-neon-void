# Game backlog

[简体中文](roadmap.zh-CN.md) · [Play](https://runchengxie.github.io/guan-neon-void/) · [Developer guide](development.md)

## Flight milestone

See the [flight guide](flight.md) for controls and retry rules. Further feature work is paused.

- [x] Add directional jets, recoil and muzzle flashes. Engines sputter below 30% hull.
- [x] Toggle the cockpit view with V. Adjust planet twilight and black hole lensing.
- [x] Give each Story sector a distinct optional pickup.
- [x] Add chapter retries, a defeat recap and unranked practice for bosses already encountered.
- [x] Let wingmates recall the last failed wave and react to streaks and low-hull kills. Add subtle portrait motion.

Next playtest on a real GPU: check jet direction on each fighter and visibility during missile volleys. Fly across the black hole to check for ghosting.

- [x] Pilot the carrier along three axes with inertia. V switches between trailing and tactical views. After six flagships, extract or keep fighting. See [Carrier controls](flight.md#carrier).
- [x] Add head movement in the fighter cockpit and a blinking idle portrait for Xingyu in the Crew Room.

## Carrier command and Story support

- [x] Right-drag or swipe to orbit the ship without changing course. Hold Shift or toggle Orders to steady the camera. Left-click to focus, right-click to fire and press R to recenter. Touch controls separate dragging, selection and firing.
- [x] Give Story pilots automatic carrier cover. Q uses the existing meter and previews a beam, barrage or guided missiles. Solo retains the original strike.
- [x] Add one emergency repair per flight and an escort objective in wave 11. See the [flight guide](flight.md).
- [ ] Playtest orientation, touch aiming and whether players need a configurable command key. Ctrl+W can close the browser tab.
- [ ] Count strikes per wave and compare repair wingmate usefulness. Check boss warnings during barrages and frame timing on real GPUs.

## Ideas to revisit after playtesting

- [ ] Playtest fighter cockpit motion. Check Xingyu’s idle animation before expanding it to other portraits or adding speech sync.

- [ ] Try one environmental hazard before designing six. Candidates include station cover, drifting debris, electric tendrils, a gravity current, reflective shields and solar flares.
- [ ] Try a closer carrier pass with escorts. Check that the fleet stays outside the arena and leaves targets readable. Consider a station or distant fleet battle only if the scene still feels empty.
- [ ] Consider shield fractures and detachable panels. Full destruction physics and a detailed cockpit interior can wait. For the recap, consider missile interceptions and the lowest hull at a kill.

## Procedural scenery and rendering

- [x] Vary the carrier sky every five waves. Bake eight samples through the atmosphere near the planet rim on Ultra. Keep the simpler glow on High and Low.

These ideas are parked until development resumes.

Higher priority

- [ ] Compare the current black hole lens with ray marching that bends light around the accretion disk. Check frame time and ghosting on Ultra.
- [ ] Try volumetric nebulae and dust. Start with a low-resolution bake and measure sector transitions on integrated GPUs before trying full-screen ray marching.
- [ ] Generate seeded asteroid belts and wreckage outside the arena. Reuse instanced meshes and keep targets visible.
- [ ] Use procedural noise for stellar surfaces and flares. Keep visual flares independent of combat hazards.
- [ ] Generate star systems and planets from fixed seeds so each sector looks the same on replay.

Medium priority

- [ ] Benchmark the [WebGPU particle experiment](development.md#optional-particle-experiment) against CPU updates for explosion debris. Include transfers and drawing. Keep WebGL available.
- [ ] Try procedural materials for armor seams and hull wear.

## Maintenance

- [ ] Document a reproducible remote Linux test run with an isolated snapshot and cleanup. Retain hardware checks for GPU effects. Extend the 30-second soak across repeated bosses, sample memory and collect comparable frame-time and pool baselines before setting CI thresholds.
- [ ] Split regular enemy behavior from boss attacks when changing them. Keep pools and queries in `EnemyManager`. Profile allocations before splitting `Projectiles`. Consider a spatial index only if separation becomes a measured bottleneck.
- [ ] Extract player aim, damage and energy rules with boundary tests. Pass smaller snapshots to the HUD and reduce access to shared `ctx`. Evaluate incremental `checkJs` for scripts.
- [x] Require the GitHub Actions `test` check on up-to-date branches before merging into `main`.
- [ ] Review preview deployments and rollback instructions. Keep the two sites' different service capabilities documented.
- [ ] Revisit dialogue templates when adding chapters or bosses. Keep compressed portraits in the game and source art in private storage. Reconsider LFS or object storage only if archive growth warrants it.

## Already on main

- [x] Three fighters are available at zero score. Reward paints still require points. [Flight guide](flight.md)
- [x] Six selectable chapters have distinct scenery and optional intermission rings. They share the same combat boundary. [Level design](level-design.md)
- [x] Three wingmate presets share a memory in the Crew Room. The 13 characters have 52 expressions. [Portraits](portraits.md)
- [x] The carrier, planetary lighting and hardware Ultra lens already exist. Adaptive resolution and pixel limits are in place. [Performance results](swarm-experiment.md)
- [x] Both Pages builds, offline checks, Blender export and the 30-second soak are available. [Development](development.md) · [Testing](testing.md)
