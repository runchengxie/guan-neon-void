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

- [x] Add Carrier with six flagships and an endless option, a 3D cockpit with head movement and a blinking Crew Room portrait for Xingyu.

## Ideas to revisit after playtesting

- [ ] Playtest carrier balance and cockpit motion. Check Xingyu’s idle animation before expanding it to other portraits or adding speech sync.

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
