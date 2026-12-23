import * as THREE from 'three';
import type { Effects } from '../rendering/effects.js';
import type { AudioSys } from '../services/audio.js';
import { discharge, FlightFx } from './flight-fx.js';
import './flight-fx-cockpit.css';
import { CarrierSupport } from '../combat/carrier-support.js';
import type { Projectiles } from '../combat/projectiles.js';
import { clamp, damp, rand, TMP } from '../core/utils.js';
import { t } from '../i18n.js';
import type { Plume } from '../models/hull-finish.js';
import { createPlayerShip, POWERUP_DEFS } from '../models/ships.js';
import type {
  EnemyEntity,
  PlayerWeapon,
  ShipModel,
  SpawnBulletOptions,
  SpawnMissileOptions,
  VariantStats,
} from '../types/entities';
import type { LoadoutPassive } from '../types/loadout.js';
import type { RuntimeContext } from '../types/runtime';
import { Cockpit } from './cockpit.js';
import {
  clampPassive,
  DEFAULT_PASSIVE,
  PASSIVE_HULL_MAX,
  PASSIVE_SHIELD_MAX,
} from './loadout.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

// 闪避冲刺方向：默认沿机头（调用前已 copy this.forward），按住 S 反向，A/D 侧向。
function applyDashDirection(self: Player, dir: THREE.Vector3, input: { down: (code: string) => boolean }): void {
  if (input.down('KeyS')) { dir.negate(); return; }
  if (input.down('KeyA')) { dir.set(-1, 0, 0).applyQuaternion(self.ship.quaternion); return; }
  if (input.down('KeyD')) { dir.set(1, 0, 0).applyQuaternion(self.ship.quaternion); return; }
}

const WEAPONS: PlayerWeapon[] = ['pulse', 'missile', 'laser'];
const PULSE_SPEED = 520;
// 修复僚机护盾增强态的染色（偏蓝紫，区别于 HUD 能量条的亮紫粉与默认护盾蓝）。
const SHIELD_BOOST_COLOR = 0x8b6fff;
const SHIELD_COLOR = 0x40c8ff;

// The far side is depth-tested against the hull. Fade both edges of the
// grazing-angle band so the center stays clear, including in ink mode.
function createShield() {
  const material = new THREE.MeshBasicMaterial({
    color: SHIELD_COLOR, transparent: true, opacity: 0, toneMapped: false,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide,
  });
  material.onBeforeCompile = shader => {
    const varying = 'varying float vFacing;\n';
    shader.vertexShader = varying + shader.vertexShader.replace('#include <project_vertex>', `
#include <project_vertex>
vFacing = dot(normalize(normalMatrix * normal), normalize(mvPosition.xyz));
`);
    shader.fragmentShader = varying + shader.fragmentShader.replace('#include <color_fragment>', `
diffuseColor.a *= smoothstep(.0,.08,vFacing) * (1. - smoothstep(.08,.36,vFacing));
`);
  };
  return new THREE.Mesh(new THREE.IcosahedronGeometry(1, 8), material);
}

function followOffset(portrait: boolean) {
  return _v.set(0, portrait ? 3.4 : 2.6, portrait ? 15.5 : 10.2);
}

/* hull stat sheets - variants trade speed for durability/firepower */
export const VARIANT_STATS: Record<string, VariantStats> = {
  interceptor: { hp: 100, shield: 60, energy: 100, speed: 1,    dmg: 1,    dashCd: 2.8 },
  striker:     { hp: 135, shield: 85, energy: 90,  speed: 0.88, dmg: 1.12, dashCd: 3.2 },
  phantom:     { hp: 80,  shield: 50, energy: 130, speed: 1.14, dmg: 0.92, dashCd: 2.2 },
};

export class Player {
  ctx: RuntimeContext;
  proj: Projectiles;
  fx: Effects;
  audio: AudioSys;
  ship: THREE.Group;
  variantId: string;
  skinHex: number;
  // 机库装配的被动改装层（持久基础层），由 applyLoadoutPassive 写入，reset() 叠加在机型基准上。
  loadoutPassive: LoadoutPassive = { ...DEFAULT_PASSIVE };
  model: ShipModel | null = null;
  readonly shieldMesh = createShield();
  private readonly flightFx = new FlightFx();
  private cockpit = false;
  private bridge?: Cockpit;
  private indicatedSpeed = -1;
  // 修复僚机生效时的临时护盾加强：记录加成前的基准上限，切离/坠落时还原。
  shieldBoostBase: number | null = null;
  shieldBoosted = false;
  private previousShield = 0;
  private lastRecharge = -10;
  // Aggregate "power aura": the hull's neon edge brightness ramps with total
  // upgrade tiers, so a fully-kitted ship reads as visibly more energised.
  // Captured base + last tier count avoid per-frame material rewrites.
  lineMatBase: THREE.Color | null = null;
  engMatBase: THREE.Color | null = null;
  lastPowerTiers = -1;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  camQuat: THREE.Quaternion;
  aimPoint: THREE.Vector3;
  interceptPoint: THREE.Vector3;
  mountIdx: number;
  smx: number;
  smy: number;
  rollVel: number;
  speed: number;

  /* hull/regen/upgrade state (assigned in reset) */
  hp!: number;
  maxHp!: number;
  shield!: number;
  maxShield!: number;
  energy!: number;
  maxEnergy!: number;
  /* missile launcher: unlimited ammo, cooldown-gated. missileVolley is how many
   * missiles a single launch fires at the locked target; missileScatter adds
   * extra locks so the volley splits across nearby enemies. M pickups arm an
   * overload that doubles the next volley. */
  missileVolley!: number;
  missileScatter!: number;
  missileDmgMul!: number;
  missileCdMul!: number;
  overloaded!: boolean;
  power!: number;
  upStacks!: Record<string, number>;
  dmgMul!: number;
  fireRateMul!: number;
  speedMul!: number;
  energyRegenMul!: number;
  laserCostMul!: number;
  dashCdMax!: number;
  novaCdMax!: number;
  assistCos!: number;
  killHeal!: number;
  weapon!: PlayerWeapon;
  dead!: boolean;
  iframes!: number;
  dashCd!: number;
  novaCd!: number;
  flareCd!: number;
  flareCdMax!: number;
  /* coordinated strike (协同合击) energy gauge */
  strikeCharge!: number;
  readonly support: CarrierSupport;
  maxStrikeCharge!: number;
  fireT!: number;
  missileT!: number;
  laserActive!: boolean;
  lastHit!: number;
  boosting!: boolean;
  dashKick!: number;
  target!: EnemyEntity | null;
  assist!: boolean;
  lastLockTarget!: EnemyEntity | null;

  /* assigned in configure() */
  mounts!: THREE.Vector3[];

  constructor(ctx: RuntimeContext) {
    this.ctx = ctx;
    this.support = new CarrierSupport(ctx);
    this.proj = ctx.proj;
    this.fx = ctx.fx;
    this.audio = ctx.audio;
    this.ship = new THREE.Group();
    this.variantId = 'interceptor';
    this.skinHex = 0x00f6ff;
    this.model = null;
    this.configure(this.variantId, this.skinHex);
    this.ship.add(this.shieldMesh);
    ctx.scene.add(this.ship);

    this.pos = this.ship.position;
    this.vel = new THREE.Vector3();
    this.camQuat = new THREE.Quaternion();
    this.aimPoint = new THREE.Vector3();
    this.interceptPoint = new THREE.Vector3();

    this.mountIdx = 0;

    this.smx = 0;
    this.smy = 0;
    this.rollVel = 0;
    this.speed = 0;

    this.reset();
  }

  /* rebuild the hull with the chosen variant + skin (menu hangar & run start) */
  configure(variantId: string, skinHex: number): void {
    if (this.model) {
      this.ship.remove(this.model);
      this.model.userData.dispose?.();
    }
    this.variantId = VARIANT_STATS[variantId] ? variantId : 'interceptor';
    this.skinHex = skinHex;
    const model = createPlayerShip(this.variantId, skinHex);
    this.model = model;
    this.ship.add(model);
    this.mounts = model.userData.mounts;
    this.lineMatBase = (model.userData.lineMat?.color as THREE.Color | undefined)?.clone() ?? null;
    const eng0 = (model.userData.engines as Plume[] | undefined)?.[0];
    this.engMatBase = eng0?.material.color.clone() ?? null;
    this.lastPowerTiers = -1;
  }

  /* 注入机库装配的被动改装（局前准备间的持久基础层）。数值在 reset() 中叠加。 */
  applyLoadoutPassive(p: LoadoutPassive): void {
    this.loadoutPassive = clampPassive(p);
  }

  reset(): void {
    const st = VARIANT_STATS[this.variantId];
    // 被动改装层：叠加在机型基准之上（hull/shield 平加，firepower/engine 加成系数）。
    // 结果再裁剪到合理上限，避免脏数据把数值撑爆。upStacks 当局临时层在其上继续叠加。
    const p = this.loadoutPassive;
    this.maxHp = clamp(st.hp + p.hull, 1, st.hp + PASSIVE_HULL_MAX);
    this.hp = this.maxHp;
    this.maxShield = clamp(st.shield + p.shield, 0, st.shield + PASSIVE_SHIELD_MAX);
    this.shield = this.maxShield;
    this.previousShield = this.shield;
    this.lastRecharge = -10;
    this.shieldMesh.visible = false;
    this.energy = st.energy; this.maxEnergy = st.energy;
    this.missileVolley = 1;
    this.missileScatter = 0;
    this.missileDmgMul = 1;
    this.missileCdMul = 1;
    this.overloaded = false;
    this.power = 1;
    /* roguelite upgrade state */
    this.upStacks = {};
    this.dmgMul = st.dmg * (1 + p.firepower);
    this.fireRateMul = 1;
    this.speedMul = st.speed * (1 + p.engine);
    this.energyRegenMul = 1;
    this.laserCostMul = 1;
    this.dashCdMax = st.dashCd;
    this.novaCdMax = 18;
    this.assistCos = 0.982;
    this.killHeal = 0;
    this.weapon = 'pulse';
    this.dead = false;
    this.iframes = 0;
    this.dashCd = 0;
    this.novaCd = 0;
    this.flareCd = 0;
    this.flareCdMax = 7;
    this.strikeCharge = 0;
    this.support.reset();
    this.maxStrikeCharge = 100;
    this.fireT = 0;
    this.missileT = 0;
    this.laserActive = false;
    this.lastHit = -10;
    this.boosting = false;
    this.dashKick = 0;
    this.target = null;
    this.assist = false;
    this.lastLockTarget = null;
    this.pos.set(0, 0, 0);
    this.vel.set(0, 0, 0);
    this.ship.quaternion.identity();
    this.ship.rotation.set(0, 0, 0);
    if (this.cockpit) this.setCockpit(false);
    this.camQuat.identity();
    // A retry or a skipped lesson may leave the old camera far outside port.
    const cam = this.ctx.camera;
    const portrait = cam.aspect < 1;
    cam.position.copy(followOffset(portrait));
    cam.quaternion.identity();
    cam.fov = portrait ? 82 : 72;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.ship.visible = true;
    this.smx = this.smy = this.rollVel = 0;
    this.model!.rotation.set(0, 0, 0);
    this.flightFx.reset(this);
    this.aimPoint.set(0, 0, -700);
    this.lastPowerTiers = -1;
    this.updatePowerAura();
  }

  get forward(): THREE.Vector3 {
    return _v.set(0, 0, -1).applyQuaternion(this.ship.quaternion);
  }

  /* ------------------------------ update ------------------------------ */
  update(dt: number, time: number): void {
    if (this.dead) return;
    this.updateRotation(dt);
    this.updateThrottle(dt);
    this.updateSkills(dt);
    this.updateWeaponSwitching();
    if (this.ctx.input.pressed('KeyV')) this.setCockpit(!this.cockpit);
    if (this.cockpit) this.bridge!.aim(this, dt);

    /* aim: crosshair ray + intercept assist */
    this.updateTarget();
    this.support.update(dt);
    this.computeAim();

    this.updateFiring(dt);
    this.updateRegen(dt, time);
    this.updateEngineFx(time, dt);
    this.updateShieldFx(time);
    this.updatePowerAura();

    /* low hp alarm */
    this.audio.alarmTick(dt, this.hp < 30);
  }

  private updateShieldFx(time: number): void {
    const mesh = this.shieldMesh;
    if (this.shield > this.previousShield) this.lastRecharge = time;
    this.previousShield = this.shield;
    mesh.visible = this.shield > 0 && this.maxShield > 0;
    if (!mesh.visible) return;
    const ratio = clamp(this.shield / this.maxShield, 0, 1);
    const flash = Math.max(0, 0.8 - 2 * (time - this.lastHit), 0.42 - (time - this.lastRecharge));
    mesh.scale.setScalar(4 + ratio * 0.45);
    mesh.material.opacity = 0.04 + ratio * 0.07 + flash;
  }

  /* 修复僚机提供的临时护盾加强：提升 maxShield 上限（当前值跟随上涨），并把
   * 护盾气泡整体染色为偏蓝紫的增强色；boost=0 时还原基础上限与配色。 */
  setShieldBoost(boost: number): void {
    const base = this.shieldBoostBase ?? this.maxShield;
    const target = Math.max(0, Math.round(base + boost));
    const delta = target - this.maxShield;
    this.shieldBoostBase = boost > 0 ? base : null;
    this.shieldBoosted = boost > 0;
    this.maxShield = target;
    this.shield = clamp(this.shield + delta, 0, this.maxShield);
    this.shieldMesh.material.color.setHex(boost > 0 ? SHIELD_BOOST_COLOR : SHIELD_COLOR);
  }

  /* aggregate power aura: brighten the hull's neon edge material in step with
   * the total upgrade tiers collected. Factor is capped so a maxed ship is
   * clearly hotter but never blows out; under the e-ink pass brighter neon
   * simply reads as darker ink edges, so the effect also survives the 纯白 theme. */
  private updatePowerAura(): void {
    if (!this.lineMatBase) return;
    const lineMat = this.model?.userData.lineMat as THREE.LineBasicMaterial | undefined;
    if (!lineMat) return;
    const tiers = Object.values(this.upStacks).reduce<number>((s, n) => s + (n || 0), 0);
    if (tiers === this.lastPowerTiers) return;
    this.lastPowerTiers = tiers;
    const factor = 1 + Math.min(Math.max(tiers, 0), 16) * 0.06; // cap +96%
    // 线框霓虹随等级变亮（每级轻微可见）
    lineMat.color.copy(this.lineMatBase).multiplyScalar(factor);
    // 引擎光晕同步增强：每级让尾焰更浓更亮
    const nozzle = (this.model?.userData.engines as Plume[] | undefined)?.[0];
    if (nozzle && this.engMatBase) nozzle.material.color.copy(this.engMatBase).multiplyScalar(factor);
    const modules = this.model?.userData.upgradeModules as THREE.Group[] | undefined;
    const thresholds = this.model?.userData.upgradeThresholds as number[] | undefined;
    if (modules && thresholds) {
      for (let i = 0; i < modules.length; i++) {
        modules[i].visible = tiers >= thresholds[i];
      }
    }
  }

  /* rotation from mouse + roll keys, plus cosmetic model bank */
  updateRotation(dt: number): void {
    const input = this.ctx.input;
    const m = input.consumeMouse();
    this.smx = damp(this.smx, m.dx, 28, dt);
    this.smy = damp(this.smy, m.dy, 28, dt);
    const SENS = 0.0024;
    const yaw = -this.smx * SENS;
    const pitch = -this.smy * SENS;

    let rollIn = 0;
    if (input.down('KeyA')) rollIn += 1;
    if (input.down('KeyD')) rollIn -= 1;
    this.rollVel = damp(this.rollVel, rollIn * 2.3, 9, dt);

    _e.set(pitch, yaw, this.rollVel * dt, 'YXZ');
    _q.setFromEuler(_e);
    this.ship.quaternion.multiply(_q).normalize();

    // Keep manual roll visible even if the mouse steers the opposite way.
    const bank = rollIn ? rollIn * 0.3 : clamp(-this.smx * 0.028, -0.85, 0.85);
    this.model!.rotation.z = damp(this.model!.rotation.z, bank, 10, dt);
    this.model!.rotation.x = damp(this.model!.rotation.x, clamp(this.smy * 0.01, -0.32, 0.32), 10, dt);
  }

  updateThrottle(dt: number): void {
    const input = this.ctx.input;
    let targetSpeed = 34;
    if (input.down('KeyW')) targetSpeed = 68;
    if (input.down('KeyS')) targetSpeed = -20;
    this.boosting = input.down('ShiftLeft') && this.energy > 3;
    if (this.boosting) {
      targetSpeed = 152;
      this.energy -= 18 * dt;
    }
    targetSpeed *= this.speedMul;
    _v2.copy(this.forward).multiplyScalar(targetSpeed);
    const k = this.boosting ? 2.6 : 3.4;
    this.vel.lerp(_v2, 1 - Math.exp(-k * dt));
    this.pos.addScaledVector(this.vel, dt);
    this.speed = this.vel.length();
  }

  updateSkills(dt: number): void {
    const { input, hud } = this.ctx;

    /* dash (directional: hold A/D/S to dodge sideways or brake-turn) */
    this.dashCd -= dt;
    this.dashKick = Math.max(0, this.dashKick - dt * 3);
    if (input.pressed('Space') && this.dashCd <= 0) {
      this.dashCd = this.dashCdMax;
      this.iframes = Math.max(this.iframes, 0.45);
      this.dashKick = 1;
      _v3.copy(this.forward);
      applyDashDirection(this, _v3, input);
      this.vel.addScaledVector(_v3, 185);
      this.audio.dash();
      this.fx.ring(this.pos, 0x00f6ff, 2, 16, 0.35);
      hud.skillFlash('dash');
      this.ctx.game.onPlayerSkill?.('dash');
    }

    /* nova */
    this.novaCd -= dt;
    if (input.pressed('KeyR') && this.novaCd <= 0) {
      this.novaCd = this.novaCdMax;
      this.fx.nova(this.pos);
      this.proj.novaBlast(this.pos);
      this.audio.nova();
      hud.skillFlash('nova');
      this.ctx.game.onPlayerSkill?.('nova');
    }

    /* flares (missile countermeasure) */
    this.flareCd -= dt;
    if (input.pressed('KeyC') && this.flareCd <= 0) {
      this.flareCd = this.flareCdMax;
      this.proj.launchFlares(this);
      this.audio.flare();
      hud.skillFlash('flare');
      this.ctx.game.onPlayerSkill?.('flare');
    }

    if (input.pressed('KeyQ') && this.strikeCharge >= this.maxStrikeCharge) this.strike();
  }

  private strike(): void {
    // Story spends the gauge only after the displayed carrier order is accepted.
    if (this.support.enabled && !this.support.fire()) return;
    this.strikeCharge = 0;
    this.fx.nova(this.pos);
    this.proj.novaBlast(this.pos);
    const { companion: c, hud, game, story } = this.ctx;
    const full = c?.alive && c.mode === 'assault' && c.pos.distanceTo(this.pos) < 60;
    if (full) c.assaultStrike(this.pos);
    this.audio.nova();
    hud.skillFlash('strike');
    game.onPlayerSkill?.('strike');
    if (!full && story?.enabled) hud.toast(t('flight.strikeAssist'), 0xffb020);
  }

  updateWeaponSwitching(): void {
    const input = this.ctx.input;
    if (input.pressed('Digit1')) this.setWeapon('pulse');
    if (input.pressed('Digit2')) this.setWeapon('missile');
    if (input.pressed('Digit3')) this.setWeapon('laser');
    if (input.pressed('KeyE')) this.cycleWeapon(1);
    const wheel = input.consumeWheel();
    if (wheel !== 0) this.cycleWeapon(wheel > 0 ? 1 : -1);
  }

  updateFiring(dt: number): void {
    const { input } = this.ctx;
    this.fireT -= dt;
    this.missileT -= dt;
    const firing = input.btn(0);
    this.laserActive = firing && this.weapon === 'laser' && this.energy > 2;

    if (firing && this.weapon === 'pulse' && this.fireT <= 0) {
      this.firePulse();
    }
    if (((firing && this.weapon === 'missile') || input.btn(2)) && this.missileT <= 0) {
      this.fireMissile();
    }
    if (this.laserActive) this.energy -= 24 * this.laserCostMul * dt;
    _v2.copy(this.pos).addScaledVector(this.forward, 2.6);
    _v3.copy(this.aimPoint).sub(_v2).normalize();
    this.proj.laserFrame(this.laserActive, _v2, _v3, (38 + 9 * (this.power - 1)) * this.dmgMul, dt);
  }

  updateRegen(dt: number, time: number): void {
    this.iframes -= dt;
    if (!this.boosting && !this.laserActive) {
      this.energy = clamp(this.energy + 16 * this.energyRegenMul * dt, 0, this.maxEnergy);
    } else {
      this.energy = clamp(this.energy, 0, this.maxEnergy);
    }
    if (time - this.lastHit > 3.2) {
      this.shield = clamp(this.shield + 14 * dt, 0, this.maxShield);
    }
    // 协同合击能量：脱战与平时都缓慢回充，配合击杀加速积累。
    this.strikeCharge = clamp(this.strikeCharge + 6 * dt, 0, this.maxStrikeCharge);
  }

  addStrikeCharge(n: number): void {
    this.strikeCharge = clamp(this.strikeCharge + n, 0, this.maxStrikeCharge);
  }

  /* Vary the length only. The mouth of each engine stays seated in the nozzle. */
  updateEngineFx(time: number, dt = this.ctx.dt): void {
    this.flightFx.update(this, dt);
    const throttle = clamp(this.speed / 100, 0.2, 1.1);
    const length = (this.boosting ? 3.4 : 0.4) + throttle * (2.45 + Math.sin(time * 31) * 0.13);
    const reversing = !this.boosting && this.ctx.input.down('KeyS');
    for (const s of this.model!.userData.engines as Plume[]) s.scale.z = reversing ? 0.22 : length;
    if (this.boosting) {
      // speed streaks rushing past the camera
      const f2 = this.forward;
      for (let i = 0; i < 2; i++) {
        _v2.copy(this.pos).addScaledVector(f2, rand(40, 90));
        _v3.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(9, 30));
        _v3.addScaledVector(f2, -_v3.dot(f2)); // keep offset perpendicular
        _v2.add(_v3);
        _v3.copy(f2).multiplyScalar(-190);
        this.fx.emit({ pos: _v2, vel: _v3, spread: 2, count: 1, color: [0.9, 2.2, 2.8], life: 0.28, size: 1.5, drag: 0.2 });
      }
    }
  }

  /* pick the enemy closest to the crosshair inside a generous cone */
  updateTarget(): void {
    _v3.set(0, 0, -1).applyQuaternion(this.camQuat);
    const camPos = this.ctx.camera.position;
    let best: EnemyEntity | null = null;
    let bestScore = -Infinity;
    for (const e of this.ctx.enemies.list) {
      if (!e.active) continue;
      _v2.copy(e.pos).sub(camPos);
      const d = _v2.length();
      if (d > 1000) continue;
      _v2.divideScalar(d);
      const dot = _v2.dot(_v3);
      if (dot < 0.9) continue; // ~26 deg cone
      const score = dot * 2.2 - d / 1000 + (e.isBoss ? 0.4 : 0);
      if (score > bestScore) { bestScore = score; best = e; }
    }
    this.target = best;
    if (best && best !== this.lastLockTarget && this.weapon === 'missile') {
      this.audio.lockOn();
    }
    this.lastLockTarget = best;
  }

  // bullets converge on the crosshair; if the locked target is near the
  // crosshair, snap the aim point to its intercept position (aim assist)
  computeAim(): void {
    const cam = this.ctx.camera;
    _v3.set(0, 0, -1).applyQuaternion(this.camQuat);
    this.aimPoint.copy(cam.position).addScaledVector(_v3, 700);
    this.assist = false;
    const t = this.target;
    if (t) {
      let tt = t.pos.distanceTo(this.pos) / PULSE_SPEED;
      TMP.v4.copy(t.pos).addScaledVector(t.vel, tt);
      tt = TMP.v4.distanceTo(this.pos) / PULSE_SPEED;
      TMP.v4.copy(t.pos).addScaledVector(t.vel, tt);
      this.interceptPoint.copy(TMP.v4);
      TMP.v5.copy(TMP.v4).sub(cam.position).normalize();
      if (TMP.v5.dot(_v3) > this.assistCos) { // magnetism cone (upgradeable)
        this.aimPoint.copy(TMP.v4);
        this.assist = true;
      }
    }
  }

  setWeapon(w: PlayerWeapon): void {
    if (this.weapon === w) return;
    this.weapon = w;
    this.proj.laserFrame(false, this.pos, null, 0, 0);
    this.audio.tone({ type: 'square', f0: 520, f1: 760, dur: 0.06, vol: 0.06 });
    // 互动序章教学检测「已切换武器」
    this.ctx.game.onWeaponSwitch?.(w);
  }

  cycleWeapon(dir: number): void {
    const i = WEAPONS.indexOf(this.weapon);
    this.setWeapon(WEAPONS[(i + dir + WEAPONS.length) % WEAPONS.length]);
  }

  firePulse(): void {
    const { audio } = this.ctx;
    this.fireT = 0.1 / this.fireRateMul;
    const dmg = (6 + (this.power - 1) * 1.7) * this.dmgMul;
    const both = this.power >= 3;
    let mounts: number[];
    if (both) {
      mounts = [0, 1];
    } else {
      this.mountIdx ^= 1;
      mounts = [this.mountIdx];
    }
    for (const mi of mounts) {
      _v.copy(this.mounts[mi]).applyQuaternion(this.ship.quaternion).add(this.pos);
      _v2.copy(this.aimPoint).sub(_v).normalize();
      const opts: SpawnBulletOptions = {
        pos: _v, dir: _v2, speed: PULSE_SPEED, dmg,
        color: 0x00f6ff, isPlayer: true, scale: 1.0, life: 1.7,
      };
      if (this.proj.spawnBullet(opts)) discharge(this, mi);
    }
    if (this.power >= 4) {
      // two extra angled streams
      _v3.set(0, 1, 0).applyQuaternion(this.ship.quaternion);
      for (const side of [-1, 1]) {
        _v.copy(this.mounts[side < 0 ? 1 : 0]).applyQuaternion(this.ship.quaternion).add(this.pos);
        _v2.copy(this.aimPoint).sub(_v).normalize();
        _q.setFromAxisAngle(_v3, side * 0.05);
        _v2.applyQuaternion(_q);
        const opts: SpawnBulletOptions = {
          pos: _v, dir: _v2, speed: PULSE_SPEED, dmg: dmg * 0.7,
          color: 0x40b0ff, isPlayer: true, scale: 0.8, life: 1.6,
        };
        this.proj.spawnBullet(opts);
      }
    }
    audio.shoot();
    // 互动序章教学检测「已开火」（每发一次；教学侧自行去重）
    this.ctx.game.onPlayerFire?.();
  }

  fireMissile(): void {
    // Unlimited ammo, cooldown-gated. Overload (M pickup) doubles the volley.
    const mult = this.overloaded ? 2 : 1;
    this.overloaded = false;
    this.missileT = (this.power >= 4 ? 0.38 : 0.5) * this.missileCdMul;
    const volley = Math.max(1, this.missileVolley) * mult;
    const dmg = (42 + (this.power - 1) * 7) * this.dmgMul * this.missileDmgMul;
    // Scatter redirects the volley to hit separate enemies one missile each;
    // otherwise every missile homes on the single locked target.
    const targets = this.missileScatter > 0
      ? this.pickScatterTargets(volley)
      : Array.from({ length: volley }, () => this.target);
    let flashes = 0;
    for (const t of targets) {
      this.mountIdx ^= 1;
      _v.copy(this.mounts[this.mountIdx]).applyQuaternion(this.ship.quaternion).add(this.pos);
      _v2.copy(this.aimPoint).sub(_v).normalize();
      const opts: SpawnMissileOptions = { pos: _v, dir: _v2, target: t, dmg };
      if (this.proj.spawnMissile(opts) && flashes++ < 2) discharge(this, this.mountIdx, true);
    }
    this.audio.missile();
    // 互动序章教学检测「已开火」
    this.ctx.game.onPlayerFire?.();
  }

  /* pick the volley's targets when scattering: the locked target first, then the
   * closest active enemies near the crosshair, cycling so a scatter volley that
   * exceeds the enemy count doubles up on the nearest targets. Falls back to the
   * aim point (null target) so a lockless scatter still launches a salvo. */
  private pickScatterTargets(n: number): (EnemyEntity | null)[] {
    const out: (EnemyEntity | null)[] = [];
    if (this.target) out.push(this.target);
    for (const e of this.ctx.enemies.list) {
      if (!e.active || e === this.target) continue;
      out.push(e);
    }
    const result: (EnemyEntity | null)[] = [];
    for (let i = 0; i < n; i++) {
      result.push(out.length > 0 ? out[i % out.length] : null);
    }
    return result;
  }

  applyPowerup(type: string): void {
    const { audio, hud, game } = this.ctx;
    audio.pickup();
    const def = (POWERUP_DEFS as Record<string, { label: string; color: number }>)[type];
    let text = def.label;
    if (type === 'H') {
      this.hp = clamp(this.hp + 35, 0, this.maxHp);
      text += ' +35';
    } else if (type === 'S') {
      this.shield = clamp(this.shield + 45, 0, this.maxShield);
      text += ' +45';
    } else if (type === 'M') {
      // 导弹过载：下一次发射免费多一轮齐射（冷却立即就绪）
      this.overloaded = true;
      this.missileT = 0;
      text += t('flight.overloadReady');
    } else if (type === 'W') {
      if (this.power < 5) {
        this.power++;
        text += ` LV${this.power}`;
      } else {
        game.addScore(500);
        text = t('flight.powerMax');
      }
    }
    hud.toast(text, def.color);
    this.fx.ring(this.pos, def.color, 1, 10, 0.4);
  }

  onKill(): void {
    if (this.killHeal > 0 && !this.dead) {
      this.hp = clamp(this.hp + this.killHeal, 0, this.maxHp);
    }
  }

  takeDamage(amt: number, src: string = 'bullet', srcPos: THREE.Vector3 | null = null): void {
    if (this.dead || this.iframes > 0) return;
    this.lastHit = this.ctx.time;
    const { fx, audio, hud } = this.ctx;
    if (srcPos) hud.damageFrom(srcPos);
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, amt);
      this.shield -= absorbed;
      amt -= absorbed;
      hud.damageFlash('shield-hit');
      audio.shieldHit();
      fx.sparks(this.pos, 0x40c8ff, 6);
    }
    if (amt > 0) {
      this.ctx.game.onCompanionEvent?.('player-hit');
      this.hp -= amt;
      hud.damageFlash('dmg');
      audio.playerHit();
      fx.sparks(this.pos, 0xff5060, 8);
      fx.shake(0.35);
      if (this.hp <= 0) this.die(src);
    } else {
      fx.shake(0.15);
    }
  }

  die(src = 'unknown'): void {
    if (this.dead) return;
    if (this.cockpit) this.setCockpit(false);
    this.dead = true;
    this.hp = 0;
    const { fx, audio } = this.ctx;
    this.proj.laserFrame(false, this.pos, null, 0, 0);
    fx.explode(this.pos, this.skinHex, 2.6);
    fx.explode(this.pos, 0xffffff, 1.6);
    fx.ring(this.pos, this.skinHex, 4, 90, 0.9);
    fx.shake(1);
    audio.explosion(1.5);
    audio.gameOver();
    this.ship.visible = false;
    this.ctx.game.gameOver(src);
  }

  // Hide the whole local assembly, including the shield, without changing
  // projection planes or affecting world-space weapon and collision anchors.
  private setCockpit(on: boolean) {
    this.bridge ??= new Cockpit(this.ctx.scene);
    this.bridge.show(on, this);
    this.cockpit = on;
    this.ship.visible = !on;
    this.indicatedSpeed = -1;
    if (!on) {
      this.camQuat.copy(this.ship.quaternion);
      this.ctx.hud.el.hud.removeAttribute('data-cockpit');
      const cam = this.ctx.camera;
      cam.position.copy(followOffset(cam.aspect < 1)).applyQuaternion(this.ship.quaternion).add(this.pos);
    }
  }

  private updateInstruments() {
    this.bridge!.instruments(this);
    const speed = Math.round(this.speed);
    if (speed === this.indicatedSpeed) return;
    this.indicatedSpeed = speed;
    this.ctx.hud.el.hud.dataset.cockpit = String(speed);
  }

  /* camera follows after all world updates so shake is fresh */
  updateCamera(dt: number): void {
    const cam = this.ctx.camera;
    const fx = this.fx;

    // 竖屏（窄高比）下把相机拉远、视野放大，飞机显得小一些，看到更多战场。
    const portrait = cam.aspect < 1;

    if (this.cockpit) {
      this.updateInstruments();
    } else if (!this.dead) {
      followOffset(portrait).applyQuaternion(this.ship.quaternion);
      _v2.copy(this.pos).add(_v);
      cam.position.lerp(_v2, 1 - Math.exp(-20 * dt));
      this.camQuat.slerp(this.ship.quaternion, 1 - Math.exp(-18 * dt));
    } else {
      // slow drift back from wreck
      _v2.copy(this.pos).addScaledVector(_v.set(0, 4, 16).applyQuaternion(this.camQuat), 1);
      cam.position.lerp(_v2, 1 - Math.exp(-1.2 * dt));
    }

    // In the cockpit, shake the struts instead of moving the firing ray.
    cam.quaternion.copy(this.camQuat);
    if (!this.cockpit) cam.quaternion.multiply(_q.setFromEuler(fx.shakeEuler));

    const boost = this.cockpit && this.bridge!.still ? 0 : (this.boosting ? 10 : 0) + this.dashKick * 12;
    const targetFov = (portrait ? 82 : 72) + boost;
    cam.fov = damp(cam.fov, targetFov, 7, dt);
    cam.updateProjectionMatrix();
    if (this.cockpit) cam.updateMatrixWorld();
  }
}
