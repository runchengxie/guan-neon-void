import * as THREE from 'three';
import { chooseBossSustainDrop, choosePowerupType, enemyDropChance } from '../combat/drops';
import type { GameSession } from '../core/game-session.js';
import { clamp, rand, TMP, UP } from '../core/utils.js';
import { t } from '../i18n.js';
import { BOSS_KINDS, createBoss, createPowerup, createShip, getAssets, POWERUP_DEFS, SHIP_COLORS } from '../models/ships.js';
import type { AudioSys } from '../services/audio.js';
import type { BossEntity, EnemyEntity, EnemyType, Powerup } from '../types/entities';
import type { RuntimeContext } from '../types/runtime';
import { enemyAI } from './ai.js';
import { advanceBossPattern, bossHpScale, bossMovementProfile } from './boss-rules';
import { _bv, _m, _q, _v, _v2, _v3 } from './scratch.js';
import { createWavePlan, getAimSpread, getAttackCaps } from './waves';

// Per-enemy stat sheet (the `def` field on EnemyEntity is typed `unknown` in
// the contract, so we narrow it locally here without touching the contract).
interface EnemyDef {
  hp: number;
  speed: number;
  score: number;
  cost: number;
  contactDmg: number;
  pool: number;
  // 运行时字段挂在 EnemyEntity.def 上（与 entities.ts 的结构类型对齐）。
  [k: string]: unknown;
}

// Extra bookkeeping fields the runtime attaches onto pooled enemies at runtime
// (set in assignTokens / updateEnemyTrail, read by the per-type AI in ai.js).
// The contract's EnemyEntity does not carry them, so they live on a local
// extension that is only used for casts within this file.
interface EnemyRuntime extends EnemyEntity {
  canAttack?: boolean;
  canDive?: boolean;
  trailAcc?: number;
}

const TYPES: Record<string, EnemyDef> = {
  scout:    { hp: 18,  speed: 52, score: 100, cost: 2,  contactDmg: 12, pool: 18 },
  kamikaze: { hp: 12,  speed: 88, score: 130, cost: 2,  contactDmg: 0,  pool: 14 },
  gunship:  { hp: 60,  speed: 28, score: 260, cost: 5,  contactDmg: 15, pool: 10 },
  heavy:    { hp: 170, speed: 16, score: 520, cost: 9,  contactDmg: 20, pool: 6 },
  elite:    { hp: 95,  speed: 34, score: 750, cost: 12, contactDmg: 15, pool: 4 },
  charger:  { hp: 26,  speed: 96, score: 160, cost: 3,  contactDmg: 26, pool: 10 },
  turret:   { hp: 120, speed: 0,  score: 300, cost: 6,  contactDmg: 14, pool: 6 },
  healer:   { hp: 70,  speed: 22, score: 360, cost: 7,  contactDmg: 8,  pool: 5, healRate: 6, healRange: 140 },
};

const TRAIL_COLORS: Record<string, number> = {
  scout: 0xff2fd6, kamikaze: 0xff3050, gunship: 0xffa030, heavy: 0xb44dff, elite: 0xaaff20,
  charger: 0xff486a, turret: 0x39c0ff, healer: 0x6cff8a,
};

export class EnemyManager {
  ctx: RuntimeContext;
  list: EnemyEntity[];
  pools: Record<string, EnemyEntity[]>;
  bossGroups: THREE.Object3D[];
  boss: BossEntity;
  powerups: Powerup[];
  wave: number;
  waveBonus = 0;
  state: 'idle' | 'intermission' | 'active';
  private carrierFinalBlow = false;
  stateT: number;
  queue: EnemyType[];
  spawnT: number;
  aimSpread: number;
  kamPulseT: number;

  // Per-type AI methods are attached via Object.assign from ./enemies/ai.js at
  // runtime; these stub bodies are overwritten, present only so tsc can see the
  // dispatch signatures used in updateEnemy(). Do not rely on the empty bodies.
  updateScout(_e: EnemyEntity, _dt: number): void {}
  updateKamikaze(_e: EnemyEntity, _dt: number): void {}
  updateGunship(_e: EnemyEntity, _dt: number): void {}
  updateHeavy(_e: EnemyEntity, _dt: number): void {}
  updateElite(_e: EnemyEntity, _dt: number): void {}
  updateCharger(_e: EnemyEntity, _dt: number): void {}
  updateTurret(_e: EnemyEntity, _dt: number): void {}
  updateHealer(_e: EnemyEntity, _dt: number): void {}

  // audio / game carry their own typed method signatures.
  private readonly audio: AudioSys;
  private readonly game: GameSession;

  constructor(ctx: RuntimeContext) {
    this.ctx = ctx;
    this.audio = ctx.audio;
    this.game = ctx.game;
    this.list = [];
    this.pools = {};

    for (const [type, def] of Object.entries(TYPES)) {
      this.pools[type] = [];
      for (let i = 0; i < def.pool; i++) {
        const group = createShip(type);
        group.visible = false;
        ctx.scene.add(group);
        const e: EnemyEntity = {
          type: type as EnemyType, def,
          group,
          pos: group.position,
          vel: new THREE.Vector3(),
          quat: group.quaternion,
          hp: 0, maxHp: 1, radius: group.userData.radius,
          active: false, isBoss: false,
          fireT: 0, burst: 0, burstT: 0,
          strafeDir: 1, wanderT: 0, wander: new THREE.Vector3(),
          spawnT: 0, hitCd: 0, score: def.score, flashT: 0,
        };
        this.pools[type].push(e);
      }
    }

    /* bosses: 6 kinds, one entity, group swapped on spawn */
    this.bossGroups = [];
    for (let k = 0; k < BOSS_KINDS.length; k++) {
      const g = createBoss(k);
      g.visible = false;
      ctx.scene.add(g);
      this.bossGroups.push(g);
    }
    this.boss = {
      type: 'boss', kind: 0, group: this.bossGroups[0],
      pos: this.bossGroups[0].position,
      vel: new THREE.Vector3(),
      quat: this.bossGroups[0].quaternion,
      hp: 0, maxHp: 1, radius: this.bossGroups[0].userData.radius, def: null,
      active: false, isBoss: true,
      variantIndex: 0, patternCycleIndex: 0,
      fireT: 0, burst: 0, burstT: 0,
      strafeDir: 1, wanderT: 0, wander: new THREE.Vector3(),
      spawnT: 0, hitCd: 0, flashT: 0, score: 5000,
      phase: 1, level: 1,
      patT: 0, patIdx: 0, pattern: 'idle', spiralA: 0, shotT: 0, volleyN: 0,
      summonT: 0, dying: false, dieT: 0, contactCd: 0,
    };

    /* powerups */
    this.powerups = [];
    for (const type of Object.keys(POWERUP_DEFS)) {
      for (let i = 0; i < 5; i++) {
        const group = createPowerup(type);
        group.visible = false;
        ctx.scene.add(group);
        this.powerups.push({ type, group, pos: group.position, active: false, life: 0, t: rand(0, 6) });
      }
    }

    /* waves */
    this.wave = 0;
    this.waveBonus = 0;
    this.state = 'idle'; // idle | intermission | active
    this.stateT = 0;
    this.queue = [];
    this.spawnT = 0;
    this.aimSpread = 0.1;

    this.kamPulseT = 0;
  }

  /* ------------------------------ waves ------------------------------ */
  // startWave 支持章节跳关：设为某章起始波次后，下一帧 beginWave 即进入该波，
  // Boss 与剧情通讯都按波次号自动衔接，无需额外处理。
  startWaves(startWave = 1) {
    this.waveBonus = 0;
    this.wave = Math.max(1, startWave) - 1;
    this.state = 'intermission';
    this.stateT = 2.2;
  }

  aliveCount() {
    let n = 0;
    for (const e of this.list) if (e.active) n++;
    return n;
  }

  beginWave() {
    this.waveBonus = 0;
    this.wave++;
    this.ctx.hud.setWave(this.wave);
    const plan = createWavePlan(this.wave);
    this.aimSpread = getAimSpread(this.wave);
    this.queue = plan.queue;
    this.spawnT = plan.spawnDelay;

    if (plan.kind === 'boss') {
      this.spawnBoss(plan.bossLevel);
      this.ctx.hud.banner(
        t('flight.incoming'),
        BOSS_KINDS[(plan.bossLevel - 1) % BOSS_KINDS.length].name,
        2.8,
      );
      this.audio.bossAlarm();
      this.audio.setIntensity(2);
    } else if (plan.kind === 'opening') {
      this.ctx.hud.banner(t('flight.firstWave'), t('flight.scouts'), 2);
      this.audio.tone({ type: 'triangle', f0: 440, f1: 660, dur: 0.25, vol: 0.1 });
    } else {
      this.ctx.hud.banner(t('flight.wave', { wave: this.wave }), t('flight.hostiles', { count: this.queue.length }), 2);
      this.audio.tone({ type: 'triangle', f0: 440, f1: 660, dur: 0.25, vol: 0.1 });
    }
    this.state = 'active';
    if (this.wave === 11 && this.ctx.player.support?.active) {
      this.ctx.hud.banner(t('support.escort'), t('support.rule'), 4);
    }
  }

  waveComplete() {
    this.ctx.player.support?.finishEscort();
    const bonus = 250 + this.wave * 50;
    this.waveBonus = bonus;
    this.game.addScore(bonus);
    this.ctx.hud.banner(t('flight.waveClear'), t('flight.bonus', { bonus }), 2);
    this.audio.waveClear();
    this.state = 'intermission';
    this.stateT = 5;
    // upgrade pick every 2 waves (boss reward handled in bossDeath)
    if (this.wave % 2 === 0 && this.wave % 5 !== 0) this.game.pendingUpgrade = true;
  }

  updateWaves(dt: number) {
    if (this.state === 'intermission') {
      this.stateT -= dt;
      if (this.stateT <= 0) this.beginWave();
    } else if (this.state === 'active') {
      // trickle spawn
      if (this.queue.length > 0) {
        this.spawnT -= dt;
        const cap = Math.min(4 + this.wave, 16);
        if (this.spawnT <= 0 && this.aliveCount() < cap) {
          this.spawnEnemy(this.queue.shift()!);
          this.spawnT = 0.55;
        }
      } else if (this.aliveCount() === 0 && !this.boss.active) {
        this.waveComplete();
      }
    }
  }

  /* ------------------------------ spawning ------------------------------ */
  spawnPos(out: THREE.Vector3, minR = 280, maxR = 520) {
    const pp = this.ctx.player.pos;
    for (let i = 0; i < 10; i++) {
      out.randomDirection().multiplyScalar(rand(minR, maxR)).add(pp);
      if (out.length() < 1050) return out;
    }
    return out.copy(pp).addScaledVector(_v3.randomDirection(), minR);
  }

  spawnEnemy(type: EnemyType, nearPos: THREE.Vector3 | null = null): EnemyEntity | null {
    let e: EnemyEntity | null = null;
    for (const cand of this.pools[type]) if (!cand.active) { e = cand; break; }
    if (!e) {
      this.ctx.metrics?.recordPoolMiss(`enemy:${type}`);
      return null;
    }
    const def = e.def as EnemyDef;
    e.active = true;
    e.group.visible = true;
    e.tutorial = false;
    e.maxHp = def.hp * (1 + this.wave * 0.03);
    e.hp = e.maxHp;
    e.spawnT = 0.6;
    e.hitCd = 0;
    e.fireT = type === 'elite' ? rand(3.5, 5) : rand(1, 2.5);
    e.burst = 0;
    e.vel.set(0, 0, 0);
    e.wanderT = 0;
    e.strafeDir = Math.random() < 0.5 ? 1 : -1;
    if (nearPos) {
      e.pos.copy(nearPos).addScaledVector(_v.randomDirection(), rand(14, 30));
    } else {
      this.spawnPos(e.pos);
    }
    if (!this.list.includes(e)) this.list.push(e);
    this.ctx.fx.flash(e.pos, SHIP_COLORS[type], 8);
    this.ctx.fx.ring(e.pos, SHIP_COLORS[type], 1, 14, 0.4);
    return e;
  }

  spawnBoss(level: number) {
    const b = this.boss;
    const kind = (level - 1) % BOSS_KINDS.length;
    const base = BOSS_KINDS[kind];
    const variantIndex = (level - 1) % base.variants.length;
    const variant = base.variants[variantIndex];
    b.kind = kind;
    b.variantIndex = variantIndex;
    b.patternCycleIndex = variant.patternCycleIndex;
    b.group = this.bossGroups[kind];
    b.pos = b.group.position;
    b.quat = b.group.quaternion;
    b.radius = b.group.userData.radius;
    b.active = true;
    b.dying = false;
    this.carrierFinalBlow = false;
    b.level = level;
    b.group.visible = true;
    // hive is tankier, annihilator is fragile but aggressive;
    // 变体的 hpScaleOverride 优先于 base boss 的缩放。
    b.maxHp = 850 * (1 + (level - 1) * 0.5) * bossHpScale(kind, variant);
    b.hp = b.maxHp;
    b.phase = 1;
    b.pattern = 'approach';
    b.patT = 3;
    b.patIdx = 0;
    b.spiralA = 0;
    b.summonT = 10;
    b.vel.set(0, 0, 0);
    this.spawnPos(b.pos, 420, 520);
    if (!this.list.includes(b)) this.list.push(b);
    this.ctx.hud.showBoss(variant.variantName);
    this.game.onBossSpawn?.(kind, variant.variantName);
  }

  spawnPowerup(pos: THREE.Vector3, forceType: string | null = null) {
    const type = forceType || choosePowerupType(Math.random());
    let powerup: Powerup | null = null;
    for (const candidate of this.powerups) {
      if (!candidate.active && candidate.type === type) {
        powerup = candidate;
        break;
      }
    }
    if (!powerup) {
      this.ctx.metrics?.recordPoolMiss(`powerup:${type}`);
      return;
    }
    powerup.active = true;
    powerup.group.visible = true;
    powerup.pos.copy(pos).addScaledVector(_v.randomDirection(), rand(1, 5));
    powerup.life = 24;
  }

  /* ------------------------------ damage / death ------------------------------ */
  damage(e: EnemyEntity, amt: number, _hitPos: THREE.Vector3, credit: boolean | 'carrier' = false) {
    if (!e.active || (e.isBoss && (e as BossEntity).dying)) return;
    e.hp -= amt;
    e.flashT = 1;
    if (e.isBoss) {
      const b = e as BossEntity;
      this.ctx.hud.bossHp(clamp(b.hp / b.maxHp, 0, 1));
      const newPhase = b.hp / b.maxHp > 0.66 ? 1 : b.hp / b.maxHp > 0.33 ? 2 : 3;
      if (newPhase !== b.phase) {
        b.phase = newPhase;
        b.patT = 2.0; // stunned pause after phase break
        b.pattern = 'rest';
        this.ctx.hud.banner(newPhase === 2 ? t('flight.shieldOverload') : t('flight.exposed'), newPhase === 2 ? t('flight.secondPhase') : t('flight.lastPhase'), 1.6);
        this.ctx.fx.explode(e.pos, 0xff2040, 2.2);
        this.audio.explosion(0.8);
        // sustain drop so the fight is a war of attrition the player can win
        this.spawnPowerup(e.pos, chooseBossSustainDrop(Math.random()));
      }
    }
    if (e.hp <= 0) this.kill(e, credit);
  }

  kill(e: EnemyEntity, credit: boolean | 'carrier' = true) {
    if (e.isBoss) {
      const b = e as BossEntity;
      if (!b.dying) {
        // Boss rewards arrive after the death animation, not on the hit frame.
        this.carrierFinalBlow = credit === 'carrier';
        b.dying = true;
        b.dieT = 1.6;
      }
      return;
    }
    e.active = false;
    e.group.visible = false;
    const color = SHIP_COLORS[e.type];
    const power = e.type === 'heavy' ? 1.8 : e.type === 'gunship' ? 1.3 : 1;
    this.ctx.fx.explode(e.pos, color, power);
    this.audio.explosion(power > 1.4 ? 0.7 : 0.15);
    if (credit) {
      this.game.registerKill(e.score, e.pos);
      if (Math.random() < enemyDropChance(e.type)) this.spawnPowerup(e.pos);
      this.game.onCompanionEvent?.('kill');
      if (credit !== 'carrier') this.ctx.player.addStrikeCharge(6);
    }
  }

  bossDeath(b: BossEntity) {
    b.active = false;
    b.group.visible = false;
    this.ctx.fx.explode(b.pos, 0xff2040, 3.2);
    this.ctx.fx.explode(b.pos, 0xffffff, 2.4);
    this.ctx.fx.ring(b.pos, 0xff6080, 10, 160, 1);
    this.audio.explosion(1.6);
    this.game.registerKill(b.score * b.level, b.pos);
    this.ctx.hud.hideBoss();
    this.ctx.hud.banner(t('flight.flagshipDown'), `+${b.score * b.level}`, 2.6);
    this.audio.setIntensity(1);
    this.game.pendingUpgrade = true;
    this.game.hubShown = false;
    if (!this.carrierFinalBlow) this.ctx.player.addStrikeCharge(40);
    for (let i = 0; i < 4; i++) {
      _v.copy(b.pos).addScaledVector(_v2.randomDirection(), rand(6, 22));
      this.spawnPowerup(_v, ['H', 'S', 'M', 'W'][i]);
    }
    // 通知外层：终章 Boss 被击败，剧情模式可在此触发 ending。
    this.game.onBossDefeated?.(b.kind);
  }

  nearestTo(pos: THREE.Vector3, maxDist = Infinity): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bd = maxDist * maxDist;
    for (const e of this.list) {
      if (!e.active) continue;
      const d = e.pos.distanceToSquared(pos);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  /* ------------------------------ helpers ------------------------------ */
  // orient ship so its -Z (model forward) points along dir
  faceDir(e: EnemyEntity, dir: THREE.Vector3, k: number, dt: number) {
    if (Math.abs(dir.y) > 0.99) return; // degenerate with UP
    _m.lookAt(_v3.set(0, 0, 0), _v2.copy(dir), UP);
    _q.setFromRotationMatrix(_m);
    e.quat.slerp(_q, 1 - Math.exp(-k * dt));
  }

  aimAtPlayer(out: THREE.Vector3, e: EnemyEntity, bulletSpeed: number, lead = 0.9) {
    const p = this.ctx.player;
    const d = e.pos.distanceTo(p.pos);
    const t = d / bulletSpeed;
    out.copy(p.pos).addScaledVector(p.vel, t * lead).sub(e.pos).normalize();
    return out;
  }

  fireBullet(e: EnemyEntity, dir: THREE.Vector3, speed: number, dmg: number, color: number) {
    // wave-scaled aim jitter: early waves miss a lot, veterans are sharp
    const s = this.aimSpread || 0.05;
    dir.x += rand(-s, s);
    dir.y += rand(-s, s);
    dir.z += rand(-s, s);
    dir.normalize();
    _v3.copy(e.pos).addScaledVector(dir, e.radius + 1.5);
    this.ctx.proj.spawnBullet({
      pos: _v3, dir, speed, dmg, color,
      isPlayer: false, scale: 1.15, life: 5, colorIntensity: 2.2,
    });
    this.audio.enemyShoot();
  }

  /* ------------------------------ attack tokens ------------------------------
   * Only a few enemies may press the attack at once (War-Thunder-style AI
   * discipline). The rest hold range and reposition, so the player always has
   * a manageable number of active threats and room to hunt instead of flee. */
  assignTokens() {
    const p = this.ctx.player;
    const { attackers: maxAtk, divers: maxDive } = getAttackCaps(this.wave);
    const cands: EnemyEntity[] = [];
    for (const e of this.list) {
      if (!e.active || e.isBoss || e.tutorial) continue;
      const er = e as EnemyRuntime;
      er.canAttack = false;
      er.canDive = false;
      cands.push(e);
    }
    cands.sort((a, b) => a.pos.distanceToSquared(p.pos) - b.pos.distanceToSquared(p.pos));
    let atk = 0, dive = 0;
    for (const e of cands) {
      const er = e as EnemyRuntime;
      if (e.type === 'kamikaze') {
        if (dive < maxDive) { er.canDive = true; dive++; }
      } else if (atk < maxAtk) {
        er.canAttack = true; atk++;
      }
    }
  }

  /* ------------------------------ boss AI ------------------------------ */
  updateBoss(b: BossEntity, dt: number, time: number) {
    if (b.dying) {
      this.updateBossDeathThroes(b, dt);
      return;
    }
    this.updateBossMovement(b, dt);
    this.updateBossVisuals(b, dt, time);
    this.updateBossContact(b, dt);
    if (this.ctx.player.dead) return;
    this.updateBossPatterns(b, dt);
  }

  updateBossDeathThroes(b: BossEntity, dt: number) {
    b.dieT -= dt;
    if (Math.random() < dt * 14) {
      _v.copy(b.pos).addScaledVector(_v2.randomDirection(), rand(4, 18));
      this.ctx.fx.explode(_v, Math.random() < 0.5 ? 0xff2040 : 0xffa030, rand(0.6, 1.2));
      this.audio.explosion(0.2);
    }
    if (b.dieT <= 0) this.bossDeath(b);
  }

  // movement: annihilator hunts close & fast, hive lumbers at long range
  updateBossMovement(b: BossEntity, dt: number) {
    const p = this.ctx.player;
    const variant = BOSS_KINDS[b.kind].variants[b.variantIndex];
    const { far: holdFar, near: holdNear, speed: moveSpd } = bossMovementProfile(b.kind, b.phase, variant);
    const d = b.pos.distanceTo(p.pos);
    _v.copy(p.pos).sub(b.pos).normalize();
    const approach = d > holdFar ? 1 : d < holdNear ? -0.7 : 0;
    _v2.crossVectors(_v, UP).normalize();
    _v.multiplyScalar(approach).addScaledVector(_v2, 0.35).normalize().multiplyScalar(moveSpd);
    b.vel.lerp(_v, 1 - Math.exp(-1.2 * dt));
    b.pos.addScaledVector(b.vel, dt);
    this.faceDir(b, _v.copy(p.pos).sub(b.pos).normalize(), 2, dt);
  }

  // animated parts (generic per-kind spinner list) + phase-3 core flicker
  updateBossVisuals(b: BossEntity, dt: number, time: number) {
    const ud = b.group.userData;
    for (const s of ud.spinners) {
      s.obj.rotation[s.axis] += dt * s.speed * (1 + b.phase * 0.4);
    }
    const pulse = 1 + 0.06 * Math.sin(time * (2 + b.phase * 2));
    ud.pulseObj.scale.setScalar(pulse);
    ud.glow.scale.setScalar((b.radius - 1) + 3.5 * Math.sin(time * 3));
    if (b.phase === 3) {
      ud.coreLineMat.color.copy(ud.coreBase).multiplyScalar(1 + 0.5 * Math.sin(time * 12));
    }
  }

  updateBossContact(b: BossEntity, dt: number) {
    const p = this.ctx.player;
    b.contactCd -= dt;
    if (!p.dead && b.contactCd <= 0 && b.pos.distanceTo(p.pos) < b.radius + 4) {
      b.contactCd = 1;
      p.takeDamage(30, 'collision', b.pos);
      _v.copy(p.pos).sub(b.pos).normalize();
      p.vel.addScaledVector(_v, 90);
    }
  }

  updateBossPatterns(b: BossEntity, dt: number) {
    b.patT -= dt;
    const forward = _v3.set(0, 0, -1).applyQuaternion(b.quat);
    const right = TMP.v4.crossVectors(forward, UP).normalize();
    const up2 = TMP.v5.crossVectors(right, forward).normalize();

    // difficulty ramps with boss level so the first encounter is a fair fight
    const lvlK = 1 + (b.level - 1) * 0.22;

    /* kind 0 DREADNOUGHT: spiral barrage + aimed volley (both in phase 3) */
    if (b.pattern === 'spiral' || (b.kind === 0 && b.phase === 3 && b.pattern === 'volley')) {
      this.bossSpiral(b, dt, forward, right, up2, lvlK);
    }
    if (b.pattern === 'volley') this.bossVolley(b, dt);
    /* kind 1 ANNIHILATOR: shotgun cones + homing missile salvos */
    if (b.pattern === 'shotgun') this.bossShotgun(b, dt);
    if (b.pattern === 'missiles') this.bossMissiles(b, dt, forward, right, up2);
    /* kind 2 HIVE TYRANT: radial pulse + drone broods */
    if (b.pattern === 'pulse') this.bossPulse(b, dt);
    if (b.pattern === 'brood') this.bossBrood(b);

    this.updateBossSummons(b, dt);

    // pattern switching: rest windows between attacks are the punish opportunity
    if (b.patT <= 0) {
      const next = advanceBossPattern(b.kind, b.patIdx, b.phase, b.level, b.patternCycleIndex);
      b.patIdx = next.index;
      b.pattern = next.pattern;
      b.patT = next.duration;
      b.volleyN = next.volleyCount;
      b.shotT = next.shotDelay;
    }
  }

  bossSpiral(b: BossEntity, dt: number, forward: THREE.Vector3, right: THREE.Vector3, up2: THREE.Vector3, lvlK: number) {
    b.shotT -= dt;
    const rate = (b.phase === 3 ? 0.08 : 0.115) / lvlK;
    if (b.shotT > 0) return;
    b.shotT = rate;
    b.spiralA += 0.46;
    const arms = b.phase >= 2 ? 3 : 2;
    for (let k = 0; k < arms; k++) {
      const a = b.spiralA + (k / arms) * Math.PI * 2;
      _v.copy(right).multiplyScalar(Math.cos(a))
        .addScaledVector(up2, Math.sin(a))
        .addScaledVector(forward, 0.5).normalize();
      _v2.copy(b.pos).addScaledVector(_v, 16);
      this.ctx.proj.spawnBullet({
        pos: _v2, dir: _v, speed: 62 + b.phase * 9 + (b.level - 1) * 8, dmg: 6,
        color: 0xff2040, isPlayer: false, scale: 1.3, life: 5, colorIntensity: 2.2,
      });
    }
  }

  bossVolley(b: BossEntity, dt: number) {
    b.shotT -= dt;
    if (b.shotT > 0 || b.volleyN <= 0) return;
    b.shotT = 0.18;
    b.volleyN--;
    this.aimAtPlayer(_v, b, 150, 0.9);
    _v.x += rand(-0.05, 0.05); _v.y += rand(-0.05, 0.05); _v.z += rand(-0.05, 0.05);
    _v.normalize();
    _v2.copy(b.pos).addScaledVector(_v, 17);
    this.ctx.proj.spawnBullet({
      pos: _v2, dir: _v, speed: 150 + (b.level - 1) * 10, dmg: 9,
      color: 0xffa030, isPlayer: false, scale: 1.4, life: 6, colorIntensity: 2.2,
    });
    this.audio.enemyShoot();
  }

  bossShotgun(b: BossEntity, dt: number) {
    b.shotT -= dt;
    if (b.shotT > 0 || b.volleyN <= 0) return;
    b.shotT = 0.55;
    b.volleyN--;
    this.aimAtPlayer(_v, b, 130, 0.85);
    for (let i = 0; i < 8 + b.phase * 2; i++) {
      _bv.copy(_v);
      _bv.x += rand(-0.15, 0.15); _bv.y += rand(-0.15, 0.15); _bv.z += rand(-0.15, 0.15);
      _bv.normalize();
      _v2.copy(b.pos).addScaledVector(_bv, 15);
      this.ctx.proj.spawnBullet({
        pos: _v2, dir: _bv, speed: rand(105, 135) + (b.level - 1) * 8, dmg: 7,
        color: 0xff6020, isPlayer: false, scale: 1.25, life: 4.5, colorIntensity: 2.2,
      });
    }
    this.audio.enemyShoot();
  }

  bossMissiles(b: BossEntity, dt: number, forward: THREE.Vector3, right: THREE.Vector3, up2: THREE.Vector3) {
    b.shotT -= dt;
    if (b.shotT > 0 || b.volleyN <= 0) return;
    b.shotT = 0.7;
    b.volleyN--;
    _v.copy(right).multiplyScalar(rand(-1, 1)).addScaledVector(up2, rand(0.3, 1)).addScaledVector(forward, 0.6).normalize();
    _v2.copy(b.pos).addScaledVector(_v, 16);
    this.ctx.proj.spawnMissile({
      pos: _v2, dir: _v, hostile: true, dmg: 22,
      speed: 70, maxSpeed: 150 + b.level * 8, turnRate: 2.0, life: 8,
    });
    this.audio.missile();
  }

  bossPulse(b: BossEntity, dt: number) {
    b.shotT -= dt;
    if (b.shotT > 0 || b.volleyN <= 0) return;
    b.shotT = 1.0;
    b.volleyN--;
    const N = 14 + b.phase * 2;
    for (let i = 0; i < N; i++) {
      _v.randomDirection();
      // bias the sphere burst toward the player hemisphere
      this.aimAtPlayer(_bv, b, 100, 0.5);
      _v.addScaledVector(_bv, 0.7).normalize();
      _v2.copy(b.pos).addScaledVector(_v, b.radius + 2);
      this.ctx.proj.spawnBullet({
        pos: _v2, dir: _v, speed: 70 + (b.level - 1) * 8, dmg: 7,
        color: 0xff20a0, isPlayer: false, scale: 1.3, life: 6, colorIntensity: 2.2,
      });
    }
    this.ctx.fx.ring(b.pos, 0xff20a0, 4, b.radius * 2.4, 0.5);
    this.audio.enemyShoot();
  }

  // one-shot summon then rest
  bossBrood(b: BossEntity) {
    let n = 0;
    for (let i = 0; i < 1 + Math.min(b.phase, 2); i++) if (this.spawnEnemy('kamikaze', b.pos)) n++;
    if (this.spawnEnemy('scout', b.pos)) n++;
    if (b.phase >= 3 && this.spawnEnemy('gunship', b.pos)) n++;
    if (n > 0) this.ctx.hud.banner(t('flight.hatch'), `× ${n}`, 1.2);
    b.pattern = 'rest';
    b.patT = Math.max(1.0, 2.4 - b.phase * 0.3);
  }

  // secondary summons for non-hive bosses (phase 2+)
  updateBossSummons(b: BossEntity, dt: number) {
    if (b.kind === 2 || b.phase < 2) return;
    b.summonT -= dt;
    if (b.summonT > 0) return;
    b.summonT = 16;
    let n = 0;
    for (let i = 0; i < 2; i++) if (this.spawnEnemy('scout', b.pos)) n++;
    if (n > 0) this.ctx.hud.banner(t('flight.reinforcements'), '', 1.2);
  }

  /* ------------------------------ powerups ------------------------------ */
  updatePowerups(dt: number, time: number) {
    const p = this.ctx.player;
    for (const pu of this.powerups) {
      if (!pu.active) continue;
      pu.life -= dt;
      pu.t += dt;
      if (pu.life <= 0) {
        pu.active = false;
        pu.group.visible = false;
        continue;
      }
      pu.group.rotation.y += dt * 2.4;
      pu.group.rotation.x = Math.sin(pu.t * 1.8) * 0.4;
      pu.group.visible = pu.life > 5 || Math.sin(time * 10) > -0.3; // expiring blink
      if (p.dead) continue;
      const d = pu.pos.distanceTo(p.pos);
      if (d < 85) {
        _v.copy(p.pos).sub(pu.pos).normalize();
        pu.pos.addScaledVector(_v, dt * Math.max(30, (85 - d) * 2.6));
      }
      if (d < 10) {
        pu.active = false;
        pu.group.visible = false;
        p.applyPowerup(pu.type);
      }
    }
  }

  /* ------------------------------ separation ------------------------------ */
  applySeparation(dt: number) {
    const n = this.list.length;
    let checks = 0;
    for (let i = 0; i < n; i++) {
      const a = this.list[i];
      if (!a.active || a.isBoss) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.list[j];
        if (!b.active || b.isBoss) continue;
        checks++;
        const radius = a.radius + b.radius + 5;
        const distanceSq = a.pos.distanceToSquared(b.pos);
        if (distanceSq < radius * radius && distanceSq > 0.01) {
          _v.copy(a.pos).sub(b.pos).normalize().multiplyScalar(26 * dt);
          a.vel.add(_v);
          b.vel.sub(_v);
        }
      }
    }
    this.ctx.metrics?.recordSeparationChecks(checks);
  }

  /* ------------------------------ main update ------------------------------ */
  update(dt: number, time: number) {
    const p = this.ctx.player;
    if (this.state !== 'idle' && !p.dead) this.updateWaves(dt);
    this.assignTokens();

    // synchronized red pulse for all kamikaze ships
    const kamMat = getAssets('kamikaze').mats.line;
    if (!kamMat.userData.base) kamMat.userData.base = kamMat.color.clone();
    kamMat.color.copy(kamMat.userData.base).multiplyScalar(1 + 0.45 * Math.sin(time * 9));

    for (const e of this.list) {
      if (!e.active) continue;
      if (this.updateSpawnAndFlash(e, dt)) continue; // still materializing
      if (e.isBoss) {
        this.updateBoss(e as BossEntity, dt, time);
        continue;
      }
      if (p.dead) {
        // drift aimlessly after player death
        e.pos.addScaledVector(e.vel, dt);
        continue;
      }
      this.updateEnemy(e, dt);
    }

    this.applySeparation(dt);
    this.updatePowerups(dt, time);
  }

  // spawn scale-in + hit flash; returns true while the AI update should wait
  updateSpawnAndFlash(e: EnemyEntity, dt: number): boolean {
    if (e.spawnT > 0) {
      e.spawnT -= dt;
      const s = clamp(1 - e.spawnT / 0.6, 0.05, 1);
      e.group.scale.setScalar(s);
      if (e.spawnT > 0.15) return true;
    } else if (e.group.scale.x !== 1) {
      e.group.scale.setScalar(1);
    }

    if (e.flashT > 0) {
      e.flashT = Math.max(0, e.flashT - dt * 5);
      const k = 1 + e.flashT * 0.14;
      if (!e.isBoss) e.group.scale.setScalar(k);
    }
    return false;
  }

  updateEnemy(e: EnemyEntity, dt: number) {
    // Per-type AI methods are attached via Object.assign from ./enemies/ai.js;
    // their signatures are declared above so the dispatch is typed.
    switch (e.type) {
      case 'scout': this.updateScout(e, dt); break;
      case 'kamikaze': this.updateKamikaze(e, dt); break;
      case 'gunship': this.updateGunship(e, dt); break;
      case 'heavy': this.updateHeavy(e, dt); break;
      case 'elite': this.updateElite(e, dt); break;
      case 'charger': this.updateCharger(e, dt); break;
      case 'turret': this.updateTurret(e, dt); break;
      case 'healer': this.updateHealer(e, dt); break;
    }
    if (!e.active) return; // may have detonated

    e.pos.addScaledVector(e.vel, dt);
    this.updateEnemyTrail(e, dt);

    // keep inside arena
    if (e.pos.length() > 1150) {
      _v.copy(e.pos).normalize();
      e.vel.addScaledVector(_v, -30 * dt * 10);
    }

    this.updateEnemyContact(e, dt);
  }

  updateEnemyTrail(e: EnemyEntity, dt: number) {
    const er = e as EnemyRuntime;
    er.trailAcc = (er.trailAcc || 0) - dt;
    if (er.trailAcc <= 0 && e.vel.lengthSq() > 120) {
      er.trailAcc = 0.05;
      _v.copy(e.vel).normalize();
      _v2.copy(e.pos).addScaledVector(_v, -e.radius * 0.9);
      _v.multiplyScalar(-10);
      this.ctx.fx.trail(_v2, _v, TRAIL_COLORS[e.type], 1.7, 0.45);
    }
  }

  // ship-vs-player collision
  updateEnemyContact(e: EnemyEntity, dt: number) {
    const p = this.ctx.player;
    e.hitCd -= dt;
    const def = e.def as EnemyDef;
    if (e.hitCd > 0 || def.contactDmg <= 0 || p.dead) return;
    if (e.tutorial) return; // 教学敌机不撞玩家、也不因碰撞自毁
    if (e.pos.distanceTo(p.pos) >= e.radius + 2.8) return;
    e.hitCd = 0.7;
    p.takeDamage(def.contactDmg, 'collision', e.pos);
    this.damage(e, 26, e.pos, true);
    _v.copy(p.pos).sub(e.pos).normalize();
    p.vel.addScaledVector(_v, 44);
    if (e.active) e.vel.addScaledVector(_v, -30);
  }

  reset() {
    for (const pool of Object.values(this.pools)) {
      for (const e of pool) { e.active = false; e.group.visible = false; e.tutorial = false; }
    }
    this.boss.active = false;
    this.boss.dying = false;
    for (const g of this.bossGroups) g.visible = false;
    for (const pu of this.powerups) { pu.active = false; pu.group.visible = false; }
    this.list.length = 0;
    this.list.push(this.boss); // boss always in list slot; inactive until spawned
    for (const pool of Object.values(this.pools)) for (const e of pool) this.list.push(e);
    this.wave = 0;
    this.state = 'idle';
    this.queue = [];
    this.ctx.hud.hideBoss();
  }
}

// Re-attach the per-type AI methods (defined in ./enemies/ai.js) as instance
// methods. They were extracted to keep this file readable; Object.assign makes
// them callable as this.updateScout(e, dt) exactly as before the split.
Object.assign(EnemyManager.prototype, enemyAI);
