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

## Carrier controls to prototype

Today, a battlefield click sets focus and fires the main gun if ready. Focus already overrides automatic targeting for turrets and attacking aircraft, even during gun cooldown. See [target selection](../src/fleet/sim.ts) and [input](../src/fleet/bridge.ts).

- [ ] Start with a third-person orbit camera. Keep the carrier centered and let the player look behind it without changing course. Keep WASD relative to the bow and E/Q vertical. Show the bow direction, limit pitch and offer a quick reset behind the stern. Restore the viewing angle after leaving the tactical view.
- [ ] Hold a command key to freeze the camera and show the cursor over the battlefield and panels. Release it to resume looking around without clearing orders. Test Ctrl as an option. Prefer a remappable key such as Shift for browsers where Ctrl+W closes the tab. Provide an on-screen toggle and a drag alternative to pointer lock. Clear held inputs and release the pointer on pause, focus loss or exit.
- [ ] Separate orders from firing. Left-click an enemy to mark it for focused fire. Clicking empty space or losing the target restores automatic selection. Right-click to fire the main gun without changing focus. Show cooldown and keep support craft on their jobs. Limit context-menu suppression to the battlefield.
- [ ] On touchscreens, distinguish orbit drags from taps and provide a separate fire button. Test aiming above and below the carrier, turning the camera while moving and issuing orders during cooldown. Panel clicks must never fire a shot.
- [ ] Playtest difficulty and orientation before considering independent hull steering or free roll.

## Friendly carrier support in Story

The existing Q strike has a 100-point cap and gains 6 points per second. A regular kill credited to the player adds 6. Boss defeat adds 40. See [player](../src/player/player.ts) and [enemy rewards](../src/enemies/enemies.ts).

- [ ] Try a short burst of defensive fire against incoming missiles first. Show its cooldown and leave threats for the pilot to evade. Hiding distant scenery must leave the defense unchanged. Keep Solo scores comparable.

- [ ] Give the distant carrier light automatic fire during combat. Prioritize incoming missiles, then harass ordinary enemies. Preserve kill credit for the pilot and test whether the carrier can clear waves on its own.
- [ ] First try turning the Story Q strike into a joint carrier attack. Reuse its meter, key and touch button. Keep Solo unchanged. Preserve the close-range defensive blast and let a nearby Assault wingmate guide the barrage. Test the call with the other presets and without a wingmate. Update the lesson and both languages together.
- [ ] Start with current charge rates. Exclude carrier fire from charge rewards, including the boss bonus. Keep normal score and progression. Let the pilot save a full charge for the next wave. If support dominates a fight, tune the salvo or Story charge rate before considering a second meter.
- [ ] Try a barrage over a marked area first. Compare it with a sustained beam against a single target and homing missiles against dispersed fighters. Preview the target before spending charge. Keep charge if the pilot cancels or the target disappears before launch.
- [ ] Show readiness and targeting on desktop and touch. Check the line of fire from the carrier during boss attacks. Keep enemy warnings readable and measure how often support is available per wave.
- [ ] Consider a repair drone at low hull. Check whether it leaves a useful role for the repair wingmate.
- [ ] Consider an escort mission with a vulnerable carrier and explicit failure conditions.

## Ideas to revisit after playtesting

- [ ] Playtest fighter cockpit motion. Check Xingyu’s idle animation before expanding it to other portraits or adding speech sync.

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
