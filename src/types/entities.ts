import type * as THREE from 'three';

// Structural shapes for the *dynamic* runtime entities. These objects are
// assembled as plain objects (enemy pools, missile slots, power-ups) rather
// than class instances, so they are described structurally here. As
// EnemyManager / Projectiles migrate to .ts these interfaces become the
// single source of truth and catch field typos / missing fields early.

export type EnemyType = 'scout' | 'kamikaze' | 'gunship' | 'heavy' | 'elite' | 'boss';

// Shared per-enemy shape (pooled fighters). Not every field is meaningful on
// every type; boss-only fields live on BossEntity.
export interface EnemyEntity {
  type: EnemyType;
  def: unknown;
  group: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  quat: THREE.Quaternion;
  hp: number;
  radius: number;
  active: boolean;
  isBoss: boolean;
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
export interface Missile {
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
