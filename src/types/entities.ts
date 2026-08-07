import type * as THREE from 'three';

// Structural shapes for the *dynamic* runtime entities. These objects are
// assembled as plain objects (enemy pools, missile slots, power-ups) rather
// than class instances, so they are described structurally here. As
// EnemyManager / Projectiles migrate to .ts these interfaces become the
// single source of truth and catch field typos / missing fields early.

export type EnemyType = 'scout' | 'kamikaze' | 'gunship' | 'heavy' | 'elite' | 'charger' | 'turret' | 'healer' | 'boss';

// Shared per-enemy shape (pooled fighters). Not every field is meaningful on
// every type; boss-only fields live on BossEntity.
export interface EnemyEntity {
  type: EnemyType;
  def: { speed: number; [k: string]: unknown } | null;
  group: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  quat: THREE.Quaternion;
  hp: number;
  maxHp: number;
  radius: number;
  active: boolean;
  isBoss: boolean;
  canAttack?: boolean;
  canDive?: boolean;
  /** 互动序章教学敌机：不参与攻击令牌、不受碰撞反伤，等玩家开火击杀。 */
  tutorial?: boolean;
  fireT: number;
  burst: number;
  burstT: number;
  strafeDir: number;
  wanderT: number;
  wander: THREE.Vector3;
  spawnT: number;
  hitCd: number;
  score: number;
  flashT: number;
}

// The single boss entity. Extends EnemyEntity with its state-machine fields.
export interface BossEntity extends EnemyEntity {
  type: 'boss';
  isBoss: true;
  maxHp: number;
  kind: number;
  variantIndex: number;
  patternCycleIndex: number;
  level: number;
  phase: number;
  patT: number;
  patIdx: number;
  pattern: string;
  spiralA: number;
  shotT: number;
  volleyN: number;
  summonT: number;
  dying: boolean;
  dieT: number;
  contactCd: number;
}

// Enemy drop pickup.
export interface Powerup {
  type: string;
  group: THREE.Object3D;
  pos: THREE.Vector3;
  active: boolean;
  life: number;
  t: number;
}

// In-flight missile (player or hostile), mirroring Projectiles.spawnMissile.
interface Missile {
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  speed: number;
  target: EnemyEntity | null;
  life: number;
  active: boolean;
  trailAcc: number;
  arm: number;
  hostile?: boolean;
}

// ---- Phase 4 shared option/state types (player / projectiles / hud) ----

// Stat sheet for a player ship variant (VARIANT_STATS).
export interface VariantStats {
  hp: number;
  shield: number;
  energy: number;
  speed: number;
  dmg: number;
  dashCd: number;
}

// A ship model returned by createShip/createPlayerShip in ships.js (still .js,
// so the return is `any`). userData carries the gameplay attachment points.
// `extends THREE.Object3D` so it keeps the full Object3D surface the runtime
// uses (add/traverse/position) while giving the attachment arrays real types.
export interface ShipModel extends THREE.Object3D {
  // THREE.Object3D#userData is typed Record<string, any>, so a constructed
  // THREE.Group is only assignable here if userData stays Record<string, any>.
  // createPlayerShip populates it with mounts/engines/lineMat/etc. at runtime;
  // callers read those fields as any (matching THREE's own loose typing).
  userData: Record<string, any>;
}

export type PlayerWeapon = 'pulse' | 'missile' | 'laser';

// Options accepted by Projectiles.spawnBullet (player.firePulse builds these).
export interface SpawnBulletOptions {
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  speed?: number;
  dmg?: number;
  radius?: number;
  life?: number;
  color?: number;
  colorIntensity?: number;
  isPlayer?: boolean;
  ally?: boolean;
  scale?: number;
  kind?: 'bullet' | 'beam';
}

// Options accepted by Projectiles.spawnMissile (player.fireMissile builds these).
export interface SpawnMissileOptions {
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  target?: EnemyEntity | null;
  dmg?: number;
  hostile?: boolean;
  speed?: number;
  maxSpeed?: number;
  turnRate?: number;
  life?: number;
}

// A decoy flare spawned by Projectiles.launchFlares.
export interface Flare {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  active: boolean;
}

// A live missile slot inside Projectiles: Missile plus system bookkeeping.
export interface MissileSlot extends Missile {
  hostile: boolean;
  flareLock: Flare | null;
  maxSpeed: number;
  turnRate: number;
  dmg: number;
}

// A character's portraits, split per mood. Each value is a standalone image URL.
export interface PortraitMap {
  neutral?: string;
  smile?: string;
  serious?: string;
  battle?: string;
}

// Options for HUD.comm.
export interface CommOptions {
  colorHex?: number;
  portrait?: string | PortraitMap;
  // 当 portrait 是情绪映射时，按 mood 取对应立绘（缺省回退 neutral / 首图）。
  mood?: keyof PortraitMap;
}

// Gameplay stats the HUD reads off the session (ctx.game is still .js/any).
export interface GameStats {
  score: number;
  hi: number;
  kills: number;
  combo: number;
  comboT: number;
  state: string;
}

// Typed container for HUD.getElementById lookups (has an index signature so
// `this.el[name]` works for dynamic screen names like showScreen(name)).
export type HudElementMap = Record<string, HTMLElement>;
