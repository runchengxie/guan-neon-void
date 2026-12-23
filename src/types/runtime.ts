import type * as THREE from 'three';
import type { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import type { Projectiles } from '../combat/projectiles.js';
import type { Companion } from '../companions/companion.js';
import type { GameSession } from '../core/game-session.js';
import type { RuntimeMetrics } from '../core/metrics.js';
import type { parseRuntimeOptions } from '../core/runtime-options.js';
import type { EnemyManager } from '../enemies/enemies.js';
import type { Input } from '../input/input.js';
import type { Player } from '../player/player.js';
import type { Effects } from '../rendering/effects.js';
import type { RenderPipeline } from '../rendering/render-pipeline.js';
import type { AudioSys } from '../services/audio.js';
import type { setupStory } from '../story/story.js';
import type { HUD } from '../ui/hud.js';
import type { Environment } from '../world/environment.js';
import type { Settings } from './settings.js';

// Cross-module shared context. System fields are typed from their owning
// modules; as those migrate to .ts (Phase 4) these references firm up
// automatically. Entity collections should be consumed via the structural
// interfaces in entities.ts so collision/AI code can be type-checked today.
export interface RuntimeContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  // Live across theme switches, quality changes and WebGL restoration.
  readonly composer: EffectComposer | null;
  // Render pipeline handle, so the environment can feed the black-hole screen
  // projection to the lensing pass each frame.
  pipeline: RenderPipeline;
  settings: Settings;
  time: number;
  dt: number;
  metrics: RuntimeMetrics;
  player: Player;
  enemies: EnemyManager;
  proj: Projectiles;
  hud: HUD;
  fx: Effects;
  env: Environment;
  audio: AudioSys;
  input: Input;
  game: GameSession;
  story: ReturnType<typeof setupStory>;
  // Companion is only present (and spawned) in story mode.
  companion?: Companion | null;
  runtime: ReturnType<typeof parseRuntimeOptions>;
}

export type { EnemyEntity, Powerup } from './entities.js';
