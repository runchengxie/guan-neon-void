// Story-mode wingman (僚机): a friendly AI ship that flies in formation with
// the player, auto-targets the nearest enemy and fires player-side bullets.
//
// Design notes (kept deliberately small so it stays contained):
// - It reuses the existing projectile + enemy systems; its bullets use
//   isPlayer:true so they hit enemies but never the player (the collision
//   pass only checks enemies for isPlayer shots).
// - It is vulnerable only to enemy *proximity* (ramming), not enemy bullets,
//   which keeps it out of the projectile collision code. That's a deliberate
//   simplification, not a balance statement.
// - Score: wingman shots are flagged `ally`, so they damage and kill enemies
//   but do NOT grant the player score (projectiles.js skips registerKill for
//   ally shots). This keeps the story-mode companion from inflating the
//   leaderboard.

import * as THREE from 'three';
import { createPlayerShip } from './ships.js';
import type { ShipModel } from './types/entities.js';
import type { EnemyEntity, RuntimeContext } from './types/runtime.js';
import { clamp } from './utils.js';

const ALLY_SKIN = 0x1f9e7a;
const ALLY_COLOR = 0x39ffa0;

const FIRE_CD = 0.16;      // seconds between shots
const BULLET_DMG = 7;
const BULLET_SPEED = 320;
const FORM_OFFSET = new THREE.Vector3(16, 2.5, -12); // right-rear of the player
const FORWARD = new THREE.Vector3(0, 0, -1);

// 僚机外观变体：随升级总层数分档切换涂装底色（每 4 级一档），
// 叠加每级轻微的亮度成长。颜色从青绿温和系渐进到更醒目的金/品红。
const WINGMAN_SKINS = [
  0x1f9e7a, // 初始：青绿（赤羽本体）
  0x21c7c7, // 4 级：青蓝
  0x36b0ff, // 8 级：电蓝
  0xc9a227, // 12 级：金
  0xff5e9a, // 16 级：品红
];

export class Wingman {
  ctx: RuntimeContext;
  ship: THREE.Group;
  model: ShipModel;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  maxHp: number;
  dmgMul: number;
  fireRateMul: number;
  respawnMul: number;
  upStacks: Record<string, number>;
  hp: number;
  fireT: number;
  dmgT: number;
  alive: boolean;
  respawnT: number;
  fillEl: HTMLElement | null;
  rootEl: HTMLElement | null;
  engMatBase: THREE.Color | null = null;
  lineMatBase: THREE.Color | null = null;
  lastPowerTiers = -1;
  _off: THREE.Vector3;
  _to: THREE.Vector3;
  _dir: THREE.Vector3;
  _aim: THREE.Vector3;
  _muzzle: THREE.Vector3;

  constructor(ctx: RuntimeContext) {
    this.ctx = ctx;
    this.ship = new THREE.Group();
    this.model = createPlayerShip('interceptor', ALLY_SKIN);
    this.ship.add(this.model);
    this.ship.visible = false;
    ctx.scene.add(this.ship);
    this.pos = this.ship.position;
    this.vel = new THREE.Vector3();
    this.maxHp = 80;
    this.dmgMul = 1;
    this.fireRateMul = 1;
    this.respawnMul = 1;
    this.upStacks = {};
    this.hp = 0;
    this.fireT = 0;
    this.dmgT = 0;
    this.alive = false;
    this.respawnT = 0;
    this.fillEl = ctx.hud?.el?.wingmanFill || null;
    this.rootEl = ctx.hud?.el?.wingman || null;
    // scratch vectors
    this._off = new THREE.Vector3();
    this._to = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._aim = new THREE.Vector3();
    this._muzzle = new THREE.Vector3();
  }

  spawn() {
    this.alive = true;
    this.hp = this.maxHp;
    this.fireT = 0;
    this.dmgT = 0;
    this.ship.visible = true;
    this.pos.copy(this.ctx.player.pos).add(FORM_OFFSET);
    this.rootEl?.classList.remove('hidden');
    this.ctx.hud.toast('僚机已就位', ALLY_COLOR);
    this.lineMatBase = (this.model.userData.lineMat?.color as THREE.Color | undefined)?.clone() ?? null;
    const eng0 = (this.model.userData.engines as THREE.Sprite[] | undefined)?.[0];
    this.engMatBase = eng0 ? (eng0.material as THREE.SpriteMaterial).color.clone() : null;
    this.lastPowerTiers = -1;
    this.updatePowerAura();
    this._syncBars();
  }

  /* 僚机外观随升级层数变化：分档切换涂装底色（变体）+ 每级轻微提亮。 */
  private updatePowerAura(): void {
    if (!this.lineMatBase || !this.engMatBase) return;
    const lineMat = this.model.userData.lineMat as THREE.LineBasicMaterial | undefined;
    if (!lineMat) return;
    const tiers = Object.values(this.upStacks).reduce<number>((s, n) => s + (n || 0), 0);
    if (tiers === this.lastPowerTiers) return;
    this.lastPowerTiers = tiers;
    // 变体：每 4 级切一档底色，让僚机随成长肉眼可见地换装
    const skin = WINGMAN_SKINS[Math.min(Math.floor(tiers / 4), WINGMAN_SKINS.length - 1)];
    this.lineMatBase = new THREE.Color(skin);
    this.engMatBase = new THREE.Color(skin).multiplyScalar(0.7);
    const factor = 1 + Math.min(Math.max(tiers, 0), 16) * 0.06; // cap +96%
    lineMat.color.copy(this.lineMatBase).multiplyScalar(factor);
    const engines = this.model.userData.engines as THREE.Sprite[] | undefined;
    if (engines) {
      for (const eng of engines) {
        (eng.material as THREE.SpriteMaterial).color.copy(this.engMatBase).multiplyScalar(factor);
      }
    }
  }

  reset() {
    this.alive = false;
    this.respawnT = 0;
    this.maxHp = 80;
    this.dmgMul = 1;
    this.fireRateMul = 1;
    this.respawnMul = 1;
    this.upStacks = {};
    this.ship.visible = false;
    this.rootEl?.classList.add('hidden');
    this._syncBars();
  }

  update(dt: number, _time: number) {
    if (!this.alive) {
      if (this.respawnT > 0) {
        this.respawnT -= dt;
        if (this.respawnT <= 0) this.spawn();
      }
      return;
    }
    const { player, enemies } = this.ctx;

    this.updatePowerAura();

    // formation: hold a slot offset behind/right of the player, rotated by
    // the player's facing so it tracks turns.
    this._off.copy(FORM_OFFSET).applyQuaternion(player.ship.quaternion);
    this._to.copy(player.pos).add(this._off);
    this._dir.copy(this._to).sub(this.pos);
    const dist = this._dir.length();
    const desired = Math.min(dist * 2.4, 64);
    if (dist > 1e-4) this._dir.divideScalar(dist);
    this.vel.lerp(this._dir.multiplyScalar(desired), clamp(dt * 3, 0, 1));
    this.pos.addScaledVector(this.vel, dt);

    // pick nearest active enemy
    let target: EnemyEntity | null = null;
    let best = Infinity;
    for (const e of enemies.list) {
      if (!e.active) continue;
      const d = e.pos.distanceToSquared(this.pos);
      if (d < best) { best = d; target = e; }
    }

    if (target) {
      // lead the target a little
      const t = target.pos.distanceTo(this.pos) / BULLET_SPEED;
      this._aim.copy(target.pos).addScaledVector(target.vel, t);
      this._dir.copy(this._aim).sub(this.pos).normalize();
      this.ship.quaternion.setFromUnitVectors(FORWARD, this._dir);

      this.fireT -= dt;
      if (this.fireT <= 0) {
        this.fireT = FIRE_CD / this.fireRateMul;
        this._muzzle.copy(this.pos).addScaledVector(this._dir, 4);
        this.ctx.proj.spawnBullet({
          pos: this._muzzle,
          dir: this._dir.clone(),
          // AI wingman fires a distinct thin/long/teal beam bolt: fast and
          // low-damage (suppression fire) rather than the player's round pulse.
          kind: 'beam',
          speed: BULLET_SPEED * 1.7,
          dmg: BULLET_DMG * 0.6 * this.dmgMul,
          radius: 0.8,
          life: 2.4,
          color: ALLY_COLOR,
          colorIntensity: 2.0,
          isPlayer: true,
          ally: true,
          scale: 0.9,
        });
      }

      // proximity damage from the enemy we're hugging
      this.dmgT -= dt;
      if (target.pos.distanceTo(this.pos) < 9 && this.dmgT <= 0) {
        this.dmgT = 0.4;
        this.hp -= 6;
      }
    } else if (this.vel.lengthSq() > 1) {
      this._dir.copy(this.vel).normalize();
      this.ship.quaternion.setFromUnitVectors(FORWARD, this._dir);
    }

    if (this.hp <= 0) {
      this.alive = false;
      this.respawnT = 9 * this.respawnMul;
      this.ship.visible = false;
      this.rootEl?.classList.add('hidden');
      this.ctx.hud.toast('僚机被击落，重组中…', ALLY_COLOR);
    }
    this._syncBars();
  }

  _syncBars() {
    if (this.fillEl) {
      this.fillEl.style.transform = `scaleX(${clamp(this.hp / this.maxHp, 0, 1)})`;
    }
  }
}
