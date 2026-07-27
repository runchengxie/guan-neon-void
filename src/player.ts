import * as THREE from 'three';
import { clamp, damp, rand, TMP } from './utils.js';
import { createPlayerShip, POWERUP_DEFS } from './ships.js';
import type { RuntimeContext } from './types/runtime';
import type {
  VariantStats,
  ShipModel,
  PlayerWeapon,
  SpawnBulletOptions,
  SpawnMissileOptions,
  EnemyEntity,
} from './types/entities';

// Local (non-exported) view of the still-.js Projectiles API. The contract
// option shapes (SpawnBulletOptions / SpawnMissileOptions) live in
// ./types/entities; projectiles.js itself is untyped so its inferred method
// signatures are over-narrow (e.g. `target = null` infers `target?: null`).
// This facade lets player.ts call proj with the real contract types.
type PlayerProjectiles = {
  spawnBullet(opts: SpawnBulletOptions): void;
  spawnMissile(opts: SpawnMissileOptions): void;
  laserFrame(active: boolean, origin: THREE.Vector3, dir: THREE.Vector3 | null, dps: number, dt: number): void;
  novaBlast(pos: THREE.Vector3): void;
  launchFlares(player: Player): void;
};

// Local (non-exported) facades for the still-.js Effects / AudioSys APIs.
// Like Projectiles, these modules are untyped, so their inferred method
// signatures are over-narrow (object-arg methods like emit/tone infer a
// `null` param). The facades give the calls real types without touching the
// contract in ./types/*.
type FxEmitOptions = {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  spread: number;
  count: number;
  color: number[];
  life: number;
  size: number;
  drag: number;
};

type FxFacade = {
  ring(pos: THREE.Vector3, color: number, a: number, b: number, c: number): void;
  trail(pos: THREE.Vector3, vel: THREE.Vector3, color: number, a: number, b: number): void;
  sparks(pos: THREE.Vector3, color: number, n: number): void;
  shake(amt: number): void;
  nova(pos: THREE.Vector3): void;
  flash(pos: THREE.Vector3, color: number, n: number): void;
  explode(pos: THREE.Vector3, color: number, scale: number): void;
  shakeEuler: THREE.Euler;
  emit(opts: FxEmitOptions): void;
};

type AudioToneOptions = { type: string; f0: number; f1: number; dur: number; vol: number };

type AudioFacade = {
  alarmTick(dt: number, lowHp: boolean): void;
  dash(): void;
  nova(): void;
  flare(): void;
  tone(opts: AudioToneOptions): void;
  pickup(): void;
  shoot(): void;
  missile(): void;
  lockOn(): void;
  shieldHit(): void;
  playerHit(): void;
  explosion(mult: number): void;
  gameOver(): void;
};

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

const WEAPONS: PlayerWeapon[] = ['pulse', 'missile', 'laser'];
const PULSE_SPEED = 520;

/* hull stat sheets - variants trade speed for durability/firepower */
export const VARIANT_STATS: Record<string, VariantStats> = {
  interceptor: { hp: 100, shield: 60, energy: 100, missiles: 8,  speed: 1,    dmg: 1,    dashCd: 2.8 },
  striker:     { hp: 135, shield: 85, energy: 90,  missiles: 12, speed: 0.88, dmg: 1.12, dashCd: 3.2 },
  phantom:     { hp: 80,  shield: 50, energy: 130, missiles: 6,  speed: 1.14, dmg: 0.92, dashCd: 2.2 },
};

export class Player {
  ctx: RuntimeContext;
  proj: PlayerProjectiles;
  fx: FxFacade;
  audio: AudioFacade;
  ship: THREE.Group;
  variantId: string;
  skinHex: number;
  model: ShipModel | null = null;
  shieldMesh: THREE.Mesh | null = null;
  // Aggregate "power aura": the hull's neon edge brightness ramps with total
  // upgrade tiers, so a fully-kitted ship reads as visibly more energised.
  // Captured base + last tier count avoid per-frame material rewrites.
  lineMatBase: THREE.Color | null = null;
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
  trailAcc: number;

  /* hull/regen/upgrade state (assigned in reset) */
  hp!: number;
  maxHp!: number;
  shield!: number;
  maxShield!: number;
  energy!: number;
  maxEnergy!: number;
  missiles!: number;
  maxMissiles!: number;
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
  trailColor!: number;

  constructor(ctx: RuntimeContext) {
    this.ctx = ctx;
    this.proj = ctx.proj as unknown as PlayerProjectiles;
    this.fx = ctx.fx as unknown as FxFacade;
    this.audio = ctx.audio as unknown as AudioFacade;
    this.ship = new THREE.Group();
    this.variantId = 'interceptor';
    this.skinHex = 0x00f6ff;
    this.model = null;
    this.configure(this.variantId, this.skinHex);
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
    this.trailAcc = 0;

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
    const model = createPlayerShip(this.variantId, skinHex) as unknown as ShipModel;
    this.model = model;
    this.ship.add(model);
    if (!this.shieldMesh) {
      const geo = new THREE.SphereGeometry(1, 24, 16);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x40c8ff, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      this.shieldMesh = new THREE.Mesh(geo, mat);
      this.shieldMesh.visible = false;
      this.ship.add(this.shieldMesh);
    }
    this.mounts = model.userData.mounts;
    this.lineMatBase = (model.userData.lineMat?.color as THREE.Color | undefined)?.clone() ?? null;
    this.lastPowerTiers = -1;
    this.trailColor = new THREE.Color(skinHex).multiplyScalar(0.85).getHex();
  }

  reset(): void {
    const st = VARIANT_STATS[this.variantId];
    this.hp = st.hp; this.maxHp = st.hp;
    this.shield = st.shield; this.maxShield = st.shield;
    this.energy = st.energy; this.maxEnergy = st.energy;
    this.missiles = st.missiles; this.maxMissiles = 24;
    this.power = 1;
    /* roguelite upgrade state */
    this.upStacks = {};
    this.dmgMul = st.dmg;
    this.fireRateMul = 1;
    this.speedMul = st.speed;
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
    this.camQuat.identity();
    this.ship.visible = true;
    this.smx = this.smy = this.rollVel = 0;
    this.aimPoint.set(0, 0, -700);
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

    /* aim: crosshair ray + intercept assist */
    this.updateTarget();
    this.computeAim();

    this.updateFiring(dt);
    this.updateRegen(dt, time);
    this.updateEngineFx(dt, time);
    this.updateShieldFx(time);
    this.updatePowerAura();

    /* low hp alarm */
    this.audio.alarmTick(dt, this.hp < 30);
  }

  /* live shield bubble: a soft additive aura whose opacity + size track the
   * current shield amount (thickness). Hidden when the shield is down. */
  private updateShieldFx(time: number): void {
    const mesh = this.shieldMesh;
    if (!mesh) return;
    if (this.shield > 0 && this.maxShield > 0) {
      const ratio = clamp(this.shield / this.maxShield, 0, 1);
      mesh.visible = true;
      const pulse = 1 + Math.sin(time * 3) * 0.03;
      mesh.scale.setScalar((3.8 + ratio * 1.0) * pulse);
      // Whisper-thin bubble: only a faint circular boundary, as little glow as
      // possible. Scales gently with shield so a fuller shield is marginally
      // more present but never a solid shell.
      (mesh.material as THREE.MeshBasicMaterial).opacity = 0.02 + ratio * 0.04;
    } else {
      mesh.visible = false;
    }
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
    lineMat.color.copy(this.lineMatBase).multiplyScalar(factor);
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

    this.model!.rotation.z = damp(this.model!.rotation.z, clamp(-this.smx * 0.028, -0.85, 0.85), 10, dt);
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
      if (input.down('KeyS')) _v3.negate();
      else if (input.down('KeyA')) _v3.set(-1, 0, 0).applyQuaternion(this.ship.quaternion);
      else if (input.down('KeyD')) _v3.set(1, 0, 0).applyQuaternion(this.ship.quaternion);
      this.vel.addScaledVector(_v3, 185);
      this.audio.dash();
      this.fx.ring(this.pos, 0x00f6ff, 2, 16, 0.35);
      hud.skillFlash('dash');
    }

    /* nova */
    this.novaCd -= dt;
    if (input.pressed('KeyR') && this.novaCd <= 0) {
      this.novaCd = this.novaCdMax;
      this.fx.nova(this.pos);
      this.proj.novaBlast(this.pos);
      this.audio.nova();
      hud.skillFlash('nova');
    }

    /* flares (missile countermeasure) */
    this.flareCd -= dt;
    if (input.pressed('KeyC') && this.flareCd <= 0) {
      this.flareCd = this.flareCdMax;
      this.proj.launchFlares(this);
      this.audio.flare();
      hud.skillFlash('flare');
    }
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
  }

  /* engine glow scale, exhaust trails and boost speed streaks */
  updateEngineFx(dt: number, time: number): void {
    const throttle01 = clamp((this.speed - 10) / 130, 0.25, 1.1);
    for (const s of this.model!.userData.engines) {
      s.scale.setScalar((1.1 + Math.sin(time * 31) * 0.12) * throttle01 * 1.35);
    }
    this.trailAcc -= dt;
    if (this.trailAcc <= 0 && this.speed > 15) {
      this.trailAcc = this.boosting ? 0.008 : 0.028;
      for (const eng of this.model!.userData.engines) {
        _v2.copy(eng.position).applyQuaternion(this.ship.quaternion).add(this.pos);
        this.fx.trail(_v2, _v.copy(this.vel).multiplyScalar(-0.35),
          this.boosting ? 0x9040ff : this.trailColor, this.boosting ? 2.6 : 1.7, this.boosting ? 0.5 : 0.35);
      }
    }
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
  }

  cycleWeapon(dir: number): void {
    const i = WEAPONS.indexOf(this.weapon);
    this.setWeapon(WEAPONS[(i + dir + WEAPONS.length) % WEAPONS.length]);
  }

  firePulse(): void {
    const { audio, fx } = this.ctx;
    this.fireT = 0.1 / this.fireRateMul;
    const dmg = (6 + (this.power - 1) * 1.7) * this.dmgMul;
    const both = this.power >= 3;
    const mounts = both ? [0, 1] : [this.mountIdx ^= 1];
    for (const mi of mounts) {
      _v.copy(this.mounts[mi]).applyQuaternion(this.ship.quaternion).add(this.pos);
      _v2.copy(this.aimPoint).sub(_v).normalize();
      const opts: SpawnBulletOptions = {
        pos: _v, dir: _v2, speed: PULSE_SPEED, dmg,
        color: 0x00f6ff, isPlayer: true, scale: 1.0, life: 1.7,
      };
      this.proj.spawnBullet(opts);
      fx.flash(_v, 0x00f6ff, 2.2);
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
  }

  fireMissile(): void {
    if (this.missiles <= 0) {
      this.missileT = 0.3;
      this.audio.tone({ type: 'square', f0: 220, f1: 160, dur: 0.1, vol: 0.07 });
      return;
    }
    this.missileT = this.power >= 4 ? 0.38 : 0.5;
    this.missiles--;
    _v.copy(this.mounts[this.mountIdx ^= 1]).applyQuaternion(this.ship.quaternion).add(this.pos);
    _v2.copy(this.aimPoint).sub(_v).normalize();
    const dmg = (42 + (this.power - 1) * 7) * this.dmgMul;
    const opts: SpawnMissileOptions = { pos: _v, dir: _v2, target: this.target, dmg };
    this.proj.spawnMissile(opts);
    this.audio.missile();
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
      this.missiles = clamp(this.missiles + 6, 0, this.maxMissiles);
      text += ' +6';
    } else if (type === 'W') {
      if (this.power < 5) {
        this.power++;
        text += ` LV${this.power}`;
      } else {
        game.addScore(500);
        text = '火力已满 +500';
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

  takeDamage(amt: number, _src: string = 'bullet', srcPos: THREE.Vector3 | null = null): void {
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
      this.ctx.game.onWingmanEvent?.('player-hit');
      this.hp -= amt;
      hud.damageFlash('dmg');
      audio.playerHit();
      fx.sparks(this.pos, 0xff5060, 8);
      fx.shake(0.35);
      if (this.hp <= 0) this.die();
    } else {
      fx.shake(0.15);
    }
  }

  die(): void {
    if (this.dead) return;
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
    this.ctx.game.gameOver();
  }

  /* camera follows after all world updates so shake is fresh */
  updateCamera(dt: number): void {
    const cam = this.ctx.camera;
    const fx = this.fx;

    // 竖屏（窄高比）下把相机拉远、视野放大，飞机显得小一些，看到更多战场。
    const portrait = cam.aspect < 1;
    const followZ = portrait ? 15.5 : 10.2;
    const followY = portrait ? 3.4 : 2.6;

    if (!this.dead) {
      _v.set(0, followY, followZ).applyQuaternion(this.ship.quaternion);
      _v2.copy(this.pos).add(_v);
      cam.position.lerp(_v2, 1 - Math.exp(-20 * dt));
      this.camQuat.slerp(this.ship.quaternion, 1 - Math.exp(-18 * dt));
    } else {
      // slow drift back from wreck
      _v2.copy(this.pos).addScaledVector(_v.set(0, 4, 16).applyQuaternion(this.camQuat), 1);
      cam.position.lerp(_v2, 1 - Math.exp(-1.2 * dt));
    }

    _q.setFromEuler(fx.shakeEuler);
    cam.quaternion.copy(this.camQuat).multiply(_q);

    const targetFov = (portrait ? 82 : 72) + (this.boosting ? 10 : 0) + this.dashKick * 12;
    cam.fov = damp(cam.fov, targetFov, 7, dt);
    cam.updateProjectionMatrix();
  }
}
