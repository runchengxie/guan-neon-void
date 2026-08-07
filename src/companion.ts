// Story-mode AI companion. Tactical mode changes are real gameplay loadouts,
// not voice-only skins: assault owns all offensive fire, repair restores and
// accelerates shields, and salvage recalls every pickup directly to the player.
// All three share one durable AI core, upgrades and HP state.

import * as THREE from 'three';
import {
  companionIdentityFromRuntime,
  companionSpawnStatus,
  companionSwitchStatus,
  getCompanionModePresentation,
} from './companion-identity.js';
import { COMPANION_MODE_ORDER, COMPANION_MODE_SPECS, type CompanionModeSpec } from './companion-modes.js';
import { CompanionRepairAura } from './companion-repair-aura.js';
import { attachCompanionSilhouette, updateCompanionSilhouette } from './companion-silhouettes.js';
import { setSalvageDropBias } from './drops.js';
import {
  preserveSalvageLife,
  SALVAGE_COLLECT_RADIUS,
  salvageRecallSpeed,
} from './salvage-rules.js';
import { createCompanionShip } from './ships.js';
import { getCompanionVoicePack } from './story-data.js';
import type { ShipModel } from './types/entities.js';
import type { EnemyEntity, Powerup, RuntimeContext } from './types/runtime.js';
import type { CompanionMode } from './types/settings.js';
import { clamp } from './utils.js';

const FORWARD = new THREE.Vector3(0, 0, -1);
const REPAIR_COOLDOWN = 38;
const REPAIR_SHIELD = 28;
const REPAIR_HULL = 10;
const REPAIR_SHIELD_REGEN = 10;
const REPAIR_HULL_REGEN = 3;
const REPAIR_REGEN_DELAY = 2.4;
// 修复僚机在场时，玩家护盾上限按当前基础值提升的比例（切离/坠落时还原）。
const REPAIR_SHIELD_MAX_BOOST = 0.35;
// 脱离战斗后的额外加速回复：在基础速率之上叠加（基础始终生效，脱离交火再提速）
const REPAIR_SHIELD_REGEN_BONUS = 10;
const REPAIR_HULL_REGEN_BONUS = 3;
const MODE_TRANSITION_DURATION = 0.72;
const MODE_TRANSITION_OUT = 0.28;

export interface SetCompanionModeOptions {
  announce?: boolean;
}

export class Companion {
  ctx: RuntimeContext;
  ship: THREE.Group;
  models: Partial<Record<CompanionMode, ShipModel>>;
  model: ShipModel;
  mode: CompanionMode;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  maxHp: number;
  dmgMul: number;
  fireRateMul: number;
  respawnMul: number;
  repairMul: number;
  salvageMul: number;
  upStacks: Record<string, number>;
  hp: number;
  fireT: number;
  dmgT: number;
  repairT: number;
  transitionT: number;
  transitionOutModel: ShipModel | null;
  transitionSwapped: boolean;
  alive: boolean;
  respawnT: number;
  fillEl: HTMLElement | null;
  rootEl: HTMLElement | null;
  lastPowerTiers = -1;
  lastSalvageQuipT = 0;
  repairAura: CompanionRepairAura;
  _off: THREE.Vector3;
  _to: THREE.Vector3;
  _dir: THREE.Vector3;
  _aim: THREE.Vector3;
  _muzzle: THREE.Vector3;
  _color: THREE.Color;

  constructor(ctx: RuntimeContext) {
    this.ctx = ctx;
    this.ship = new THREE.Group();
    this.models = {};
    this.mode = ctx.settings?.companionMode ?? 'assault';
    this.model = this.ensureModel(this.mode);
    this.model.visible = true;
    this.ship.visible = false;
    ctx.scene.add(this.ship);
    this.pos = this.ship.position;
    this.vel = new THREE.Vector3();
    this.maxHp = 80;
    this.dmgMul = 1;
    this.fireRateMul = 1;
    this.respawnMul = 1;
    this.repairMul = 1;
    this.salvageMul = 1;
    this.upStacks = {};
    this.hp = 0;
    this.fireT = 0;
    this.dmgT = 0;
    this.repairT = 8;
    this.transitionT = 0;
    this.transitionOutModel = null;
    this.transitionSwapped = false;
    this.alive = false;
    this.respawnT = 0;
    this.fillEl = ctx.hud?.el?.companionFill || null;
    this.rootEl = ctx.hud?.el?.companion || null;
    this._off = new THREE.Vector3();
    this._to = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._aim = new THREE.Vector3();
    this._muzzle = new THREE.Vector3();
    this._color = new THREE.Color();
    this.repairAura = new CompanionRepairAura(ctx.scene);
    this.syncSalvageState();
    this.syncModeHud();
  }

  private ensureModel(mode: CompanionMode): ShipModel {
    let model = this.models[mode];
    if (!model) {
      const identity = companionIdentityFromRuntime(this.ctx.runtime);
      const presentation = getCompanionModePresentation(mode, identity);
      model = createCompanionShip(mode, COMPANION_MODE_SPECS[mode].color, presentation.persona);
      attachCompanionSilhouette(model, mode);
      model.visible = false;
      this.models[mode] = model;
      this.ship.add(model);
    }
    return model;
  }

  private syncSalvageState(): void {
    setSalvageDropBias(this.alive && this.mode === 'salvage');
  }

  // 修复模式在场：玩家护盾上限按比例提升并染色；离开修复/坠落/重置时还原。
  private syncPlayerShieldBoost(): void {
    const player = this.ctx.player;
    const active = this.alive && this.mode === 'repair';
    const amount = active ? Math.round(player.maxShield * REPAIR_SHIELD_MAX_BOOST) : 0;
    player.setShieldBoost(amount);
  }

  setMode(mode: CompanionMode, { announce = false }: SetCompanionModeOptions = {}): void {
    if (!COMPANION_MODE_ORDER.includes(mode)) return;
    const changed = mode !== this.mode;
    if (changed) {
      const outgoing = Object.values(this.models).find((model) => model?.visible) ?? this.model;
      for (const model of Object.values(this.models)) {
        if (!model) continue;
        model.visible = false;
        model.scale.setScalar(1);
      }
      this.mode = mode;
      this.repairAura.hide();
      this.model = this.ensureModel(mode);
      this.fireT = 0;
      if (this.alive && outgoing !== this.model) {
        outgoing.visible = true;
        this.model.visible = false;
        this.transitionOutModel = outgoing;
        this.transitionT = MODE_TRANSITION_DURATION;
        this.transitionSwapped = false;
      } else {
        this.model.visible = true;
        this.transitionOutModel = null;
        this.transitionT = 0;
        this.transitionSwapped = true;
      }
      this.lastPowerTiers = -1;
      this.updatePowerAura();
    }
    this.syncSalvageState();
    this.syncPlayerShieldBoost();
    this.syncModeHud();
    if (changed && announce) {
      const spec = COMPANION_MODE_SPECS[mode];
      const identity = companionIdentityFromRuntime(this.ctx.runtime);
      this.ctx.audio?.tone?.({ type: 'sine', f0: 620, f1: 1180, dur: 0.12, vol: 0.06 });
      if (this.alive) {
        this.ctx.fx?.ring?.(this.pos, spec.color, 3, 18, 0.34);
        this.ctx.fx?.sparks?.(this.pos, spec.accent, 12);
      }
      this.ctx.hud.toast(companionSwitchStatus(mode, identity), spec.color);
      this.ctx.game.onCompanionEvent?.('mode-switch');
      this.announceIncarnation(mode, spec);
    }
  }

  // 切换化身时播放该化身的登场台词，即使剧情总开关 ?story 没开也常驻显示
  private announceIncarnation(mode: CompanionMode, spec: CompanionModeSpec): void {
    const pack = getCompanionVoicePack(mode, companionIdentityFromRuntime(this.ctx.runtime));
    const lines = pack?.lines?.modeSwitch;
    if (lines && lines.length > 0) {
      const line = lines[Math.floor(Math.random() * lines.length)];
      this.ctx.hud.comm(pack.name, line, {
        colorHex: spec.color,
        portrait: pack.portrait,
        mood: 'smile',
      });
    }
  }

  private syncModeHud(): void {
    const spec = COMPANION_MODE_SPECS[this.mode];
    const presentation = getCompanionModePresentation(
      this.mode,
      companionIdentityFromRuntime(this.ctx.runtime),
    );
    if (this.rootEl) {
      if (this.rootEl.dataset) this.rootEl.dataset.mode = this.mode;
      const label = this.rootEl.querySelector?.('label');
      if (label) label.textContent = `${presentation.persona}·${presentation.modeLabel}`;
    }
    if (this.fillEl) {
      this.fillEl.style.background = `#${spec.color.toString(16).padStart(6, '0')}`;
      this.fillEl.style.boxShadow = `0 0 10px #${spec.color.toString(16).padStart(6, '0')}`;
    }
  }

  spawn(): void {
    this.setMode(this.ctx.settings?.companionMode ?? 'assault');
    for (const model of Object.values(this.models)) {
      if (!model) continue;
      model.visible = false;
      model.scale.setScalar(1);
    }
    this.model = this.ensureModel(this.mode);
    this.model.visible = true;
    this.transitionT = 0;
    this.transitionOutModel = null;
    this.transitionSwapped = true;
    this.alive = true;
    this.hp = this.maxHp;
    this.fireT = 0;
    this.dmgT = 0;
    this.ship.visible = true;
    const form = COMPANION_MODE_SPECS[this.mode].formation;
    this._off.set(form[0], form[1], form[2]);
    this.pos.copy(this.ctx.player.pos).add(this._off);
    this.rootEl?.classList.remove('hidden');
    const spec = COMPANION_MODE_SPECS[this.mode];
    const identity = companionIdentityFromRuntime(this.ctx.runtime);
    this.ctx.hud.toast(companionSpawnStatus(this.mode, identity), spec.color);
    this.lastPowerTiers = -1;
    this.updatePowerAura();
    this.syncSalvageState();
    this.syncPlayerShieldBoost();
    this._syncBars();
  }

  private updatePowerAura(): void {
    const tiers = Object.values(this.upStacks).reduce<number>((sum, n) => sum + (n || 0), 0);
    if (tiers === this.lastPowerTiers) return;
    this.lastPowerTiers = tiers;
    const spec = COMPANION_MODE_SPECS[this.mode];
    const factor = 1 + Math.min(Math.max(tiers, 0), 16) * 0.055;
    const mix = Math.min(Math.floor(tiers / 4) * 0.12, 0.42);
    this._color.setHex(spec.color).lerp(new THREE.Color(spec.accent), mix);
    const lineMat = this.model.userData.lineMat as THREE.LineBasicMaterial | undefined;
    if (lineMat) lineMat.color.copy(this._color).multiplyScalar(factor);
    const engines = this.model.userData.engines as THREE.Sprite[] | undefined;
    if (engines) {
      for (const engine of engines) {
        (engine.material as THREE.SpriteMaterial).color.copy(this._color).multiplyScalar(factor * 0.75);
      }
    }
  }

  reset(): void {
    this.alive = false;
    this.respawnT = 0;
    this.maxHp = 80;
    this.dmgMul = 1;
    this.fireRateMul = 1;
    this.respawnMul = 1;
    this.repairMul = 1;
    this.salvageMul = 1;
    this.upStacks = {};
    this.repairT = 8;
    this.transitionT = 0;
    this.transitionOutModel = null;
    this.transitionSwapped = false;
    this.ship.visible = false;
    this.repairAura.hide();
    this.rootEl?.classList.add('hidden');
    this.syncSalvageState();
    this.syncPlayerShieldBoost();
    this._syncBars();
  }

  private updateFormation(dt: number): void {
    const { player } = this.ctx;
    const form = COMPANION_MODE_SPECS[this.mode].formation;
    this._off.set(form[0], form[1], form[2]).applyQuaternion(player.ship.quaternion);
    this._to.copy(player.pos).add(this._off);
    this._dir.copy(this._to).sub(this.pos);
    const dist = this._dir.length();
    const desired = Math.min(dist * 2.4, 64);
    if (dist > 1e-4) this._dir.divideScalar(dist);
    this.vel.lerp(this._dir.multiplyScalar(desired), clamp(dt * 3, 0, 1));
    this.pos.addScaledVector(this.vel, dt);
  }

  private nearestTarget(): EnemyEntity | null {
    // 互动序章教学期间僚机只跟随不交战，避免代打教学敌机。
    if (this.ctx.story?.prologueActive) return null;
    let target: EnemyEntity | null = null;
    let best = Infinity;
    for (const enemy of this.ctx.enemies.list) {
      if (!enemy.active) continue;
      const d = enemy.pos.distanceToSquared(this.pos);
      if (d < best) {
        best = d;
        target = enemy;
      }
    }
    return target;
  }

  private fireAt(target: EnemyEntity, dt: number): void {
    const spec = COMPANION_MODE_SPECS[this.mode];
    const leadT = target.pos.distanceTo(this.pos) / spec.bulletSpeed;
    this._aim.copy(target.pos).addScaledVector(target.vel, leadT);
    this._dir.copy(this._aim).sub(this.pos).normalize();
    this.ship.quaternion.setFromUnitVectors(FORWARD, this._dir);
    this.fireT -= dt;
    if (this.fireT > 0) return;
    this.fireT = spec.fireCooldown / this.fireRateMul;
    const mounts = this.model.userData.mounts as THREE.Vector3[] | undefined;
    const shotCount = this.mode === 'assault' ? 2 : 1;
    for (let i = 0; i < shotCount; i++) {
      if (mounts?.length) {
        this._muzzle.copy(mounts[i % mounts.length]).applyQuaternion(this.ship.quaternion).add(this.pos);
      } else {
        this._muzzle.copy(this.pos).addScaledVector(this._dir, 4);
      }
      this.ctx.proj.spawnBullet({
        pos: this._muzzle,
        dir: this._dir,
        kind: 'beam',
        speed: spec.bulletSpeed,
        dmg: spec.damage * this.dmgMul,
        radius: this.mode === 'assault' ? 0.78 : 0.7,
        life: 2.4,
        color: spec.color,
        colorIntensity: 2,
        isPlayer: true,
        ally: true,
        scale: this.mode === 'assault' ? 0.9 : 0.72,
      });
    }
  }

  // 给玩家叠加一层 shield/hull 回复（已按上限截断），基础速率与脱战加成共用。
  private applyRepairRegen(
    player: typeof this.ctx.player,
    shieldRate: number,
    hullRate: number,
    dt: number,
  ): void {
    if (player.shield < player.maxShield) {
      player.shield = clamp(player.shield + shieldRate * this.repairMul * dt, 0, player.maxShield);
    }
    if (player.hp < player.maxHp) {
      player.hp = clamp(player.hp + hullRate * this.repairMul * dt, 0, player.maxHp);
    }
  }

  // 协同合击：玩家触发合击且强袭僚机在附近时，僚机倾泻一轮强化光束弹幕。
  assaultStrike(_origin?: THREE.Vector3): void {
    const spec = COMPANION_MODE_SPECS.assault;
    const target = this.nearestTarget();
    const baseDir = target
      ? target.pos.clone().sub(this.pos).normalize()
      : FORWARD.clone();
    const mounts = this.model.userData.mounts as THREE.Vector3[] | undefined;
    const up = new THREE.Vector3(0, 1, 0);
    const n = 6;
    for (let i = 0; i < n; i++) {
      this._dir.copy(baseDir).applyAxisAngle(up, ((i - (n - 1) / 2) / n) * 0.7);
      const muzzle = mounts?.length
        ? (mounts[i % mounts.length] as THREE.Vector3).clone().applyQuaternion(this.ship.quaternion).add(this.pos)
        : this.pos.clone().addScaledVector(this._dir, 4);
      this.ctx.proj.spawnBullet({
        pos: muzzle,
        dir: this._dir,
        kind: 'beam',
        speed: spec.bulletSpeed * 1.4,
        dmg: spec.damage * this.dmgMul * 1.6,
        radius: 0.95,
        life: 2.6,
        color: spec.color,
        colorIntensity: 3,
        isPlayer: true,
        ally: true,
        scale: 1.1,
      });
    }
    this.ctx.fx?.ring?.(this.pos, spec.color, 3, 26, 0.5);
  }

  private updateRepair(dt: number, time: number): void {
    this.repairT = Math.max(0, this.repairT - dt);
    if (this.mode !== 'repair') {
      this.repairAura.update(dt, time, this.ctx.player.pos, false);
      return;
    }
    // repair 化身自身缓慢回血，与玩家护盾回复同速
    if (this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + REPAIR_SHIELD_REGEN * this.repairMul * dt);
      this._syncBars();
    }
    const player = this.ctx.player;
    // 基础修复：始终生效，即便在交火中受到伤害也不会被打断（底层恒定速率）
    this.applyRepairRegen(player, REPAIR_SHIELD_REGEN, REPAIR_HULL_REGEN, dt);
    // 脱离战斗加成：一段时间未受击后，在基础速率之上再叠加一层更快的回复
    const outOfCombat = time - player.lastHit > REPAIR_REGEN_DELAY;
    if (outOfCombat) {
      this.applyRepairRegen(player, REPAIR_SHIELD_REGEN_BONUS, REPAIR_HULL_REGEN_BONUS, dt);
    }
    const needsAura = player.shield < player.maxShield || player.hp < player.maxHp;
    this.repairAura.update(dt, time, player.pos, needsAura);
    if (this.repairT > 0) return;
    const shieldNeed = player.maxShield > 0 && player.shield < player.maxShield * 0.62;
    const hullNeed = player.maxHp > 0 && player.hp < player.maxHp * 0.82;
    if (!shieldNeed && !hullNeed) return;
    const oldShield = player.shield;
    const oldHp = player.hp;
    player.shield = clamp(player.shield + REPAIR_SHIELD * this.repairMul, 0, player.maxShield);
    player.hp = clamp(player.hp + REPAIR_HULL * this.repairMul, 0, player.maxHp);
    this.repairT = REPAIR_COOLDOWN;
    const shieldGain = Math.round(player.shield - oldShield);
    const hullGain = Math.round(player.hp - oldHp);
    this.ctx.fx?.ring?.(player.pos, COMPANION_MODE_SPECS.repair.color, 3, 32, 0.75);
    this.ctx.fx?.ring?.(this.pos, COMPANION_MODE_SPECS.repair.accent, 2, 18, 0.55);
    this.repairAura.pulse();
    this.ctx.audio?.pickup?.();
    const repairName = getCompanionModePresentation(
      'repair',
      companionIdentityFromRuntime(this.ctx.runtime),
    ).persona;
    this.ctx.hud.toast(
      `${repairName}修复脉冲 · 护盾 +${shieldGain} · 结构 +${hullGain}`,
      COMPANION_MODE_SPECS.repair.color,
    );
    this.ctx.game.onCompanionEvent?.('repair');
  }

  private collectSalvagePowerup(powerup: Powerup): void {
    powerup.active = false;
    powerup.group.visible = false;
    this.ctx.fx?.ring?.(powerup.pos, COMPANION_MODE_SPECS.salvage.color, 1, 9, 0.38);
    this.ctx.fx?.flash?.(this.pos, COMPANION_MODE_SPECS.salvage.accent, 4);
    this.ctx.player.applyPowerup(powerup.type);
    if (this.lastSalvageQuipT <= 0) {
      this.lastSalvageQuipT = 8;
      this.ctx.game.onCompanionEvent?.('salvage');
    }
  }

  private updateSalvage(dt: number): void {
    if (this.mode !== 'salvage' || this.ctx.player.dead) return;
    this.lastSalvageQuipT = Math.max(0, this.lastSalvageQuipT - dt);
    const powerups = this.ctx.enemies.powerups;
    if (!powerups) return;
    const playerPos = this.ctx.player.pos;
    const collectRadiusSq = SALVAGE_COLLECT_RADIUS * SALVAGE_COLLECT_RADIUS;
    for (const powerup of powerups) {
      if (!powerup.active) continue;
      powerup.life = preserveSalvageLife(powerup.life);
      this._dir.copy(playerPos).sub(powerup.pos);
      const distance = this._dir.length();
      if (distance <= SALVAGE_COLLECT_RADIUS) {
        this.collectSalvagePowerup(powerup);
        continue;
      }
      if (distance > 1e-4) this._dir.divideScalar(distance);
      powerup.pos.addScaledVector(
        this._dir,
        dt * salvageRecallSpeed(distance, this.salvageMul),
      );
      if (powerup.pos.distanceToSquared(playerPos) <= collectRadiusSq) {
        this.collectSalvagePowerup(powerup);
      }
    }
  }

  private updateTransition(dt: number): boolean {
    if (this.transitionT <= 0) return false;
    this.transitionT = Math.max(0, this.transitionT - dt);
    const elapsed = MODE_TRANSITION_DURATION - this.transitionT;
    if (elapsed < MODE_TRANSITION_OUT) {
      const out = this.transitionOutModel;
      if (out) {
        const t = elapsed / MODE_TRANSITION_OUT;
        out.scale.setScalar(Math.max(0.04, 1 - t * t));
      }
      return true;
    }
    if (!this.transitionSwapped) {
      if (this.transitionOutModel) {
        this.transitionOutModel.visible = false;
        this.transitionOutModel.scale.setScalar(1);
      }
      this.model.visible = true;
      this.model.scale.setScalar(0.08);
      this.transitionSwapped = true;
      const spec = COMPANION_MODE_SPECS[this.mode];
      this.ctx.fx?.flash?.(this.pos, spec.accent, 10);
      this.ctx.fx?.ring?.(this.pos, spec.color, 2, 24, 0.45);
      this.ctx.fx?.sparks?.(this.pos, spec.color, 16);
    }
    const t = clamp(
      (elapsed - MODE_TRANSITION_OUT) / (MODE_TRANSITION_DURATION - MODE_TRANSITION_OUT),
      0,
      1,
    );
    this.model.scale.setScalar(0.08 + (1 - (1 - t) ** 3) * 0.92);
    if (this.transitionT <= 0) {
      this.model.scale.setScalar(1);
      this.transitionOutModel = null;
    }
    return true;
  }

  update(dt: number, time: number): void {
    if (!this.alive) {
      this.syncSalvageState();
      if (this.respawnT > 0) {
        this.respawnT -= dt;
        if (this.respawnT <= 0) this.spawn();
      }
      return;
    }
    this.updatePowerAura();
    this.updateFormation(dt);
    updateCompanionSilhouette(this.model, this.mode, time);
    if (this.transitionOutModel) {
      const outgoingMode = this.transitionOutModel.userData.mode as CompanionMode | undefined;
      if (outgoingMode) updateCompanionSilhouette(this.transitionOutModel, outgoingMode, time);
    }
    if (this.updateTransition(dt)) {
      this.repairAura.update(dt, time, this.ctx.player.pos, false);
      this._syncBars();
      return;
    }
    this.updateRepair(dt, time);
    this.updateSalvage(dt);

    const target = this.nearestTarget();
    if (target) {
      if (COMPANION_MODE_SPECS[this.mode].attacks) this.fireAt(target, dt);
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
      this.repairAura.hide();
      this.rootEl?.classList.add('hidden');
      this.syncSalvageState();
      this.syncPlayerShieldBoost();
      const identity = companionIdentityFromRuntime(this.ctx.runtime);
      const message = identity === 'presets'
        ? 'AI 僚机被击落，XINGYU 载荷重组中…'
        : 'AI 僚机被击落，战术化身重组中…';
      this.ctx.hud.toast(message, COMPANION_MODE_SPECS[this.mode].color);
    }
    this._syncBars();
  }

  _syncBars(): void {
    if (this.fillEl) {
      this.fillEl.style.transform = `scaleX(${clamp(this.hp / this.maxHp, 0, 1)})`;
    }
  }
}
