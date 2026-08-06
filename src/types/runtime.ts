import type * as THREE from 'three';
import type { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import type { AudioSys } from '../audio.js';
import type { Companion } from '../companion.js';
import type { Effects } from '../effects.js';
import type { EnemyManager } from '../enemies.js';
import type { Environment } from '../environment.js';
import type { GameSession } from '../game-session.js';
import type { HUD } from '../hud.js';
import type { Input } from '../input.js';
import type { RuntimeMetrics } from '../metrics.js';
import type { Player } from '../player.js';
import type { Projectiles } from '../projectiles.js';
import type { RenderPipeline } from '../render-pipeline.js';
import type { parseRuntimeOptions } from '../runtime-options.js';
import type { setupStory } from '../story.js';
import type { Settings } from './settings.js';

export type GameState =
  | 'menu'
  | 'playing'
  | 'paused'
  | 'dying'
  | 'gameover'
  | 'victory'
  | 'upgrade'
  | 'story';

// The single source of truth for the game's runtime state machine. Typing it
// as a union lets the main loop and UI logic get exhaustiveness checks and
// prevents hand-typed variants like 'game-over' from compiling.
//
// Cross-module shared context. System fields are typed from their owning
// modules; as those migrate to .ts (Phase 4) these references firm up
// automatically. Entity collections should be consumed via the structural
// interfaces in entities.ts so collision/AI code can be type-checked today.
export interface RuntimeContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  // EffectComposer from renderPipeline; null when the low-quality path renders
  // straight to the canvas (no post-processing).
  composer: EffectComposer | null;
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

export type { BossEntity, EnemyEntity, Missile, Powerup } from './entities.js';
