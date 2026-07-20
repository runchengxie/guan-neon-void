import * as THREE from 'three';
import { rand, randInt, clamp, TMP, UP } from './utils.js';
import { createShip, createBoss, createPowerup, SHIP_COLORS, POWERUP_DEFS, getAssets, BOSS_KINDS } from './ships.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _bv = new THREE.Vector3(); // boss pattern scratch (do not alias TMP.*)
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();

const TYPES = {
  scout:    { hp: 18,  speed: 52, score: 100, cost: 2,  contactDmg: 12, pool: 18 },
  kamikaze: { hp: 12,  speed: 88, score: 130, cost: 2,  contactDmg: 0,  pool: 14 },
  gunship:  { hp: 60,  speed: 28, score: 260, cost: 5,  contactDmg: 15, pool: 10 },
  heavy:    { hp: 170, speed: 16, score: 520, cost: 9,  contactDmg: 20, pool: 6 },
  elite:    { hp: 95,  speed: 34, score: 750, cost: 12, contactDmg: 15, pool: 4 },
};

const TRAIL_COLORS = {
  scout: 0xff2fd6, kamikaze: 0xff3050, gunship: 0xffa030, heavy: 0xb44dff, elite: 0xaaff20,
};

export class EnemyManager {
  constructor(ctx) {
    this.ctx = ctx;
    this.list = [];
    this.pools = {};

    for (const [type, def] of Object.entries(TYPES)) {
      this.pools[type] = [];
      for (let i = 0; i < def.pool; i++) {
        const group = createShip(type);
        group.visible = false;
        ctx.scene.add(group);
        const e = {
          type, def, group,
          pos: group.position,
          vel: new THREE.Vector3(),
          quat: group.quaternion,
          hp: 0, radius: group.userData.radius,
          active: false, isBoss: false,
          fireT: 0, burst: 0, burstT: 0,
          strafeDir: 1, wanderT: 0, wander: new THREE.Vector3(),
          spawnT: 0, hitCd: 0, score: def.score, flashT: 0,
        };
        this.pools[type].push(e);
      }
    }

    /* bosses: 3 kinds, one entity, group swapped on spawn */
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
      hp: 0, maxHp: 1, radius: this.bossGroups[0].userData.radius,
      active: false, isBoss: true,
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
    this.state = 'idle'; // idle | intermission | active
    this.stateT = 0;
    this.queue = [];
    this.spawnT = 0;
    this.aimSpread = 0.1;

    this.kamPulseT = 0;
  }

  /* ------------------------------ waves ------------------------------ */
  startWaves() {
    this.wave = 0;
    this.state = 'intermission';
    this.stateT = 2.2;
  }

  aliveCount() {
    let n = 0;
    for (const e of this.list) if (e.active) n++;
    return n;
  }

  beginWave() {
    this.wave++;
    this.ctx.hud.setWave(this.wave);
    const w = this.wave;
    // enemy aim spread shrinks as waves progress (rookie gunners early on)
    this.aimSpread = Math.max(0.02, 0.115 - w * 0.008);

    if (w % 5 === 0) {
      const level = Math.ceil(w / 5);
      this.spawnBoss(level);
      this.queue = ['scout', 'scout'];
      this.spawnT = 4;
      this.ctx.hud.banner('⚠ 旗舰来袭 ⚠', BOSS_KINDS[(level - 1) % BOSS_KINDS.length].name, 2.8);
      this.ctx.audio.bossAlarm();
      this.ctx.audio.setIntensity(2);
    } else if (w === 1) {
      this.queue = ['scout', 'scout', 'scout'];
      this.spawnT = 0.4;
      this.ctx.hud.banner('第 1 波', '侦察编队 × 3', 2);
      this.ctx.audio.tone({ type: 'triangle', f0: 440, f1: 660, dur: 0.25, vol: 0.1 });
    } else {
      let budget = 4 + w * 2.2;
      this.queue = [];
      const unlocked = ['scout'];
      if (w >= 3) unlocked.push('kamikaze');
      if (w >= 4) unlocked.push('gunship');
      if (w >= 6) unlocked.push('heavy');
      let guard = 60;
      while (budget > 0 && guard-- > 0) {
        const t = unlocked[randInt(0, unlocked.length - 1)];
        const def = TYPES[t];
        if (def.cost > budget + 1) continue;
        this.queue.push(t);
        budget -= def.cost;
      }
      // elites: guaranteed presence from wave 11 (missile threat - bring flares)
      if (w > 10) {
        this.queue.push('elite');
        if (w >= 17) this.queue.push('elite');
      }
      this.spawnT = 0.4;
      this.ctx.hud.banner(`第 ${w} 波`, `敌机编队 × ${this.queue.length}`, 2);
      this.ctx.audio.tone({ type: 'triangle', f0: 440, f1: 660, dur: 0.25, vol: 0.1 });
    }
    this.state = 'active';
  }

  waveComplete() {
    const bonus = 250 + this.wave * 50;
    this.ctx.game.addScore(bonus);
    this.ctx.hud.banner('波次肃清', `奖励 +${bonus}`, 2);
    this.ctx.audio.waveClear();
    this.state = 'intermission';
    this.stateT = 5;
    // upgrade pick every 2 waves (boss reward handled in bossDeath)
    if (this.wave % 2 === 0 && this.wave % 5 !== 0) this.ctx.game.pendingUpgrade = true;
  }

  updateWaves(dt) {
    if (this.state === 'intermission') {
      this.stateT -= dt;
      if (this.stateT <= 0) this.beginWave();
    } else if (this.state === 'active') {
      // trickle spawn
      if (this.queue.length > 0) {
        this.spawnT -= dt;
        const cap = Math.min(4 + this.wave, 16);
        if (this.spawnT <= 0 && this.aliveCount() < cap) {
          this.spawnEnemy(this.queue.shift());
          this.spawnT = 0.55;
        }
      } else if (this.aliveCount() === 0 && !this.boss.active) {
        this.waveComplete();
      }
    }
  }

  /* ------------------------------ spawning ------------------------------ */
  spawnPos(out, minR = 280, maxR = 520) {
    const pp = this.ctx.player.pos;
    for (let i = 0; i < 10; i++) {
      out.randomDirection().multiplyScalar(rand(minR, maxR)).add(pp);
      if (out.length() < 1050) return out;
    }
    return out.copy(pp).addScaledVector(_v3.randomDirection(), minR);
  }

  spawnEnemy(type, nearPos = null) {
    let e = null;
    for (const cand of this.pools[type]) if (!cand.active) { e = cand; break; }
    if (!e) return null;
    e.active = true;
    e.group.visible = true;
    e.hp = e.def.hp * (1 + this.wave * 0.03);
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

  spawnBoss(level) {
    const b = this.boss;
    const kind = (level - 1) % BOSS_KINDS.length;
    b.kind = kind;
    b.group = this.bossGroups[kind];
    b.pos = b.group.position;
    b.quat = b.group.quaternion;
    b.radius = b.group.userData.radius;
    b.active = true;
    b.dying = false;
    b.level = level;
    b.group.visible = true;
    // hive is tankier, annihilator is fragile but aggressive
    const hpK = kind === 2 ? 1.25 : kind === 1 ? 0.85 : 1;
    b.maxHp = 850 * (1 + (level - 1) * 0.5) * hpK;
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
    this.ctx.hud.showBoss(BOSS_KINDS[kind].name);
  }

  spawnPowerup(pos, forceType = null) {
    const roll = Math.random();
    const type = forceType || (roll < 0.28 ? 'H' : roll < 0.5 ? 'S' : roll < 0.75 ? 'M' : 'W');
    let p = null;
    for (const cand of this.powerups) if (!cand.active && cand.type === type) { p = cand; break; }
    if (!p) return;
    p.active = true;
    p.group.visible = true;
    p.pos.copy(pos).addScaledVector(_v.randomDirection(), rand(1, 5));
    p.life = 24;
  }

  /* ------------------------------ damage / death ------------------------------ */
  damage(e, amt, hitPos, fromPlayer = false) {
    if (!e.active || (e.isBoss && e.dying)) return;
    e.hp -= amt;
    e.flashT = 1;
    if (e.isBoss) {
      this.ctx.hud.bossHp(clamp(e.hp / e.maxHp, 0, 1));
      const newPhase = e.hp / e.maxHp > 0.66 ? 1 : e.hp / e.maxHp > 0.33 ? 2 : 3;
      if (newPhase !== e.phase) {
        e.phase = newPhase;
        e.patT = 2.0; // stunned pause after phase break
        e.pattern = 'rest';
        this.ctx.hud.banner(newPhase === 2 ? '旗舰护盾过载' : '旗舰核心暴露', newPhase === 2 ? 'PHASE 2' : 'FINAL PHASE', 1.6);
        this.ctx.fx.explode(e.pos, 0xff2040, 2.2);
        this.ctx.audio.explosion(0.8);
        // sustain drop so the fight is a war of attrition the player can win
        this.spawnPowerup(e.pos, Math.random() < 0.5 ? 'H' : 'S');
      }
    }
    if (e.hp <= 0) this.kill(e, fromPlayer);
  }

  kill(e, fromPlayer = true) {
    if (e.isBoss) {
      if (!e.dying) {
        e.dying = true;
        e.dieT = 1.6;
      }
      return;
    }
    e.active = false;
    e.group.visible = false;
    const color = SHIP_COLORS[e.type];
    const power = e.type === 'heavy' ? 1.8 : e.type === 'gunship' ? 1.3 : 1;
    this.ctx.fx.explode(e.pos, color, power);
    this.ctx.audio.explosion(power > 1.4 ? 0.7 : 0.15);
    if (fromPlayer) {
      this.ctx.game.registerKill(e.score, e.pos);
      const dropChance = e.type === 'elite' ? 0.65 : e.type === 'heavy' ? 0.55 : e.type === 'gunship' ? 0.3 : 0.13;
      if (Math.random() < dropChance) this.spawnPowerup(e.pos);
    }
  }

  bossDeath(b) {
    b.active = false;
    b.group.visible = false;
    this.ctx.fx.explode(b.pos, 0xff2040, 3.2);
    this.ctx.fx.explode(b.pos, 0xffffff, 2.4);
    this.ctx.fx.ring(b.pos, 0xff6080, 10, 160, 1);
    this.ctx.audio.explosion(1.6);
    this.ctx.game.registerKill(b.score * b.level, b.pos);
    this.ctx.hud.hideBoss();
    this.ctx.hud.banner('旗舰击破', `+${b.score * b.level}`, 2.6);
    this.ctx.audio.setIntensity(1);
    this.ctx.game.pendingUpgrade = true;
    for (let i = 0; i < 4; i++) {
      _v.copy(b.pos).addScaledVector(_v2.randomDirection(), rand(6, 22));
      this.spawnPowerup(_v, ['H', 'S', 'M', 'W'][i]);
    }
  }

  nearestTo(pos, maxDist = Infinity) {
    let best = null;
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
  faceDir(e, dir, k, dt) {
    if (Math.abs(dir.y) > 0.99) return; // degenerate with UP
    _m.lookAt(_v3.set(0, 0, 0), _v2.copy(dir), UP);
    _q.setFromRotationMatrix(_m);
    e.quat.slerp(_q, 1 - Math.exp(-k * dt));
  }

  aimAtPlayer(out, e, bulletSpeed, lead = 0.9) {
    const p = this.ctx.player;
    const d = e.pos.distanceTo(p.pos);
    const t = d / bulletSpeed;
    out.copy(p.pos).addScaledVector(p.vel, t * lead).sub(e.pos).normalize();
    return out;
  }

  fireBullet(e, dir, speed, dmg, color) {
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
    this.ctx.audio.enemyShoot();
  }

  /* ------------------------------ attack tokens ------------------------------
   * Only a few enemies may press the attack at once (War-Thunder-style AI
   * discipline). The rest hold range and reposition, so the player always has
   * a manageable number of active threats and room to hunt instead of flee. */
  assignTokens() {
    const p = this.ctx.player;
    const maxAtk = Math.min(2 + Math.floor(this.wave / 4), 5);
    const maxDive = this.wave < 6 ? 1 : 2;
    const cands = [];
    for (const e of this.list) {
      if (!e.active || e.isBoss) continue;
      e.canAttack = false;
      e.canDive = false;
      cands.push(e);
    }
    cands.sort((a, b) => a.pos.distanceToSquared(p.pos) - b.pos.distanceToSquared(p.pos));
    let atk = 0, dive = 0;
    for (const e of cands) {
      if (e.type === 'kamikaze') {
        if (dive < maxDive) { e.canDive = true; dive++; }
      } else if (atk < maxAtk) {
        e.canAttack = true; atk++;
      }
    }
  }

  /* ------------------------------ per-type AI ------------------------------ */
  updateScout(e, dt) {
    const p = this.ctx.player;
    e.wanderT -= dt;
    if (e.wanderT <= 0) {
      e.wanderT = rand(1.8, 3.2);
      e.wander.randomDirection().multiplyScalar(rand(12, 30));
    }
    const d = e.pos.distanceTo(p.pos);
    if (e.canAttack) {
      _v.copy(p.pos).add(e.wander).sub(e.pos).normalize();
      if (d < 60) _v.negate(); // too close - break away
    } else {
      // hold a wide perch and circle - no pressure on the player
      _v.copy(p.pos).add(e.wander).sub(e.pos).normalize();
      _v2.crossVectors(_v, UP).normalize().multiplyScalar(e.strafeDir);
      const approach = d > 340 ? 0.9 : d < 200 ? -0.9 : 0;
      _v.multiplyScalar(approach).addScaledVector(_v2, 0.85).normalize();
    }
    _v.multiplyScalar(e.def.speed);
    e.vel.lerp(_v, 1 - Math.exp(-1.7 * dt));
    this.faceDir(e, e.vel.lengthSq() > 1 ? _v.copy(e.vel).normalize() : _v.set(0, 0, -1), 5, dt);

    // fire when roughly facing the player
    e.fireT -= dt;
    if (e.burst > 0) {
      e.burstT -= dt;
      if (e.burstT <= 0) {
        e.burst--;
        e.burstT = 0.1;
        this.fireBullet(e, this.aimAtPlayer(_v, e, 210), 210, 5, 0xff2fd6);
      }
    } else if (e.canAttack && e.fireT <= 0 && d < 420 && !p.dead) {
      _v2.set(0, 0, -1).applyQuaternion(e.quat);
      this.aimAtPlayer(_v, e, 210);
      if (_v.dot(_v2) > 0.9) {
        e.burst = 3;
        e.burstT = 0;
        e.fireT = rand(1.6, 2.8);
      }
    }
  }

  updateKamikaze(e, dt, time) {
    const p = this.ctx.player;
    const d = e.pos.distanceTo(p.pos);
    if (e.canDive) {
      this.aimAtPlayer(_v, e, 130, 0.6);
      const speed = e.def.speed + Math.min(50, d * 0.1);
      _v.multiplyScalar(speed);
      // proximity warning while diving
      if (d < 130 && !p.dead) this.ctx.audio.kamikazeWarn();
    } else {
      // loiter outside strike range, waiting for a dive token
      _v.copy(p.pos).sub(e.pos).normalize();
      _v2.crossVectors(_v, UP).normalize().multiplyScalar(e.strafeDir);
      const approach = d > 260 ? 0.8 : d < 150 ? -1 : 0;
      _v.multiplyScalar(approach).addScaledVector(_v2, 0.9).normalize().multiplyScalar(e.def.speed * 0.55);
    }
    e.vel.lerp(_v, 1 - Math.exp(-3 * dt));
    this.faceDir(e, _v.copy(e.vel).normalize(), 8, dt);
    e.group.rotateZ(dt * 6); // menacing spin
    if (d < e.radius + 7 && !p.dead) {
      // detonate
      e.hp = 0;
      e.active = false;
      e.group.visible = false;
      this.ctx.fx.explode(e.pos, 0xff3050, 1.5);
      this.ctx.audio.explosion(0.5);
      p.takeDamage(24, 'kamikaze', e.pos);
      _v.copy(p.pos).sub(e.pos).normalize();
      p.vel.addScaledVector(_v, 55);
    }
  }

  updateGunship(e, dt) {
    const p = this.ctx.player;
    const d = e.pos.distanceTo(p.pos);
    // hold range while strafing sideways; unengaged gunships stay much farther
    const near = e.canAttack ? 170 : 300;
    const far = e.canAttack ? 260 : 420;
    _v.copy(p.pos).sub(e.pos).normalize();
    _v2.crossVectors(_v, UP).normalize().multiplyScalar(e.strafeDir);
    let approach = 0;
    if (d > far) approach = 1; else if (d < near) approach = -0.8;
    _v.multiplyScalar(approach).addScaledVector(_v2, 0.7).normalize().multiplyScalar(e.def.speed);
    e.vel.lerp(_v, 1 - Math.exp(-1.6 * dt));
    this.faceDir(e, this.aimAtPlayer(_v, e, 130), 3, dt);
    if (Math.random() < dt * 0.15) e.strafeDir *= -1;

    e.fireT -= dt;
    if (e.canAttack && e.fireT <= 0 && d < 480 && !p.dead) {
      e.fireT = rand(2.2, 3);
      // 5-way spread aimed at player
      this.aimAtPlayer(_v, e, 120);
      _v2.crossVectors(_v, UP).normalize();
      _v3.crossVectors(_v, _v2);
      for (let i = -2; i <= 2; i++) {
        const a = i * 0.11;
        TMP.v5.copy(_v).addScaledVector(_v2, Math.sin(a)).normalize();
        this.fireBullet(e, TMP.v5, 120, 7, 0xffa030);
      }
    }
  }

  updateHeavy(e, dt) {
    const p = this.ctx.player;
    const d = e.pos.distanceTo(p.pos);
    _v.copy(p.pos).sub(e.pos).normalize();
    const wantD = e.canAttack ? 300 : 430;
    const approach = d > wantD ? 1 : d < wantD * 0.66 ? -0.5 : 0.15;
    _v.multiplyScalar(approach * e.def.speed);
    e.vel.lerp(_v, 1 - Math.exp(-1.2 * dt));
    this.faceDir(e, this.aimAtPlayer(_v, e, 150), 1.6, dt);

    e.fireT -= dt;
    if (e.burst > 0) {
      e.burstT -= dt;
      if (e.burstT <= 0) {
        e.burst--;
        e.burstT = 0.22;
        this.fireBullet(e, this.aimAtPlayer(_v, e, 150), 150, 12, 0xb44dff);
      }
    } else if (e.canAttack && e.fireT <= 0 && d < 560 && !p.dead) {
      if (Math.random() < 0.72) {
        e.burst = 3;
        e.burstT = 0;
      } else {
        // radial ring burst
        _v2.set(0, 0, -1).applyQuaternion(e.quat);
        _v3.crossVectors(_v2, UP).normalize();
        TMP.v4.crossVectors(_v2, _v3);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          _v.copy(_v2).multiplyScalar(0.8)
            .addScaledVector(_v3, Math.cos(a) * 0.6)
            .addScaledVector(TMP.v4, Math.sin(a) * 0.6).normalize();
          this.fireBullet(e, _v, 95, 8, 0xb44dff);
        }
      }
      e.fireT = rand(3, 3.8);
    }
  }

  // 精英导弹艇: keeps long range, launches homing missiles, light suppressive fire
  updateElite(e, dt) {
    const p = this.ctx.player;
    const d = e.pos.distanceTo(p.pos);
    const near = e.canAttack ? 260 : 340;
    const far = e.canAttack ? 380 : 480;
    _v.copy(p.pos).sub(e.pos).normalize();
    _v2.crossVectors(_v, UP).normalize().multiplyScalar(e.strafeDir);
    let approach = 0;
    if (d > far) approach = 1; else if (d < near) approach = -0.9;
    _v.multiplyScalar(approach).addScaledVector(_v2, 0.6).normalize().multiplyScalar(e.def.speed);
    e.vel.lerp(_v, 1 - Math.exp(-1.5 * dt));
    this.faceDir(e, this.aimAtPlayer(_v, e, 150), 2.5, dt);
    if (Math.random() < dt * 0.12) e.strafeDir *= -1;

    // homing missile launch (signature attack; not gated by attack tokens -
    // the missile is counterable and elites hold long range anyway)
    e.fireT -= dt;
    if (e.fireT <= 0 && d < 640 && !p.dead) {
      e.fireT = rand(7.5, 9.5);
      this.aimAtPlayer(_v, e, 100, 0.5);
      _v3.copy(e.pos).addScaledVector(_v, e.radius + 2).add(TMP.v5.set(0, 1.2, 0));
      this.ctx.proj.spawnMissile({
        pos: _v3, dir: _v, hostile: true, dmg: 24,
        speed: 60, maxSpeed: 155, turnRate: 1.9, life: 8,
      });
      this.ctx.audio.missile();
      this.ctx.fx.flash(_v3, 0xaaff20, 5);
    }

    // light pulse bursts between missiles
    e.burstT -= dt;
    if (e.burst > 0) {
      if (e.burstT <= 0) {
        e.burst--;
        e.burstT = 0.14;
        this.fireBullet(e, this.aimAtPlayer(_v, e, 190), 190, 5, 0xaaff20);
      }
    } else if (e.canAttack && e.burstT <= 0 && d < 420 && !p.dead && Math.random() < dt * 0.4) {
      e.burst = 2;
      e.burstT = 0;
    }
  }

  /* ------------------------------ boss AI ------------------------------ */
  updateBoss(b, dt, time) {
    const p = this.ctx.player;
    const ud = b.group.userData;

    if (b.dying) {
      b.dieT -= dt;
      if (Math.random() < dt * 14) {
        _v.copy(b.pos).addScaledVector(_v2.randomDirection(), rand(4, 18));
        this.ctx.fx.explode(_v, Math.random() < 0.5 ? 0xff2040 : 0xffa030, rand(0.6, 1.2));
        this.ctx.audio.explosion(0.2);
      }
      if (b.dieT <= 0) this.bossDeath(b);
      return;
    }

    // movement: annihilator hunts close & fast, hive lumbers at long range
    const holdFar = b.kind === 1 ? 220 : b.kind === 2 ? 330 : 280;
    const holdNear = b.kind === 1 ? 140 : b.kind === 2 ? 240 : 190;
    const moveSpd = (b.kind === 1 ? 17 : b.kind === 2 ? 8 : 11) + b.phase * 3;
    const d = b.pos.distanceTo(p.pos);
    _v.copy(p.pos).sub(b.pos).normalize();
    const approach = d > holdFar ? 1 : d < holdNear ? -0.7 : 0;
    _v2.crossVectors(_v, UP).normalize();
    _v.multiplyScalar(approach).addScaledVector(_v2, 0.35).normalize().multiplyScalar(moveSpd);
    b.vel.lerp(_v, 1 - Math.exp(-1.2 * dt));
    b.pos.addScaledVector(b.vel, dt);
    this.faceDir(b, _v.copy(p.pos).sub(b.pos).normalize(), 2, dt);

    // animated parts (generic per-kind spinner list)
    for (const s of ud.spinners) {
      s.obj.rotation[s.axis] += dt * s.speed * (1 + b.phase * 0.4);
    }
    const pulse = 1 + 0.06 * Math.sin(time * (2 + b.phase * 2));
    ud.pulseObj.scale.setScalar(pulse);
    ud.glow.scale.setScalar((b.radius - 1) + 3.5 * Math.sin(time * 3));
    if (b.phase === 3) {
      ud.coreLineMat.color.copy(ud.coreBase).multiplyScalar(1 + 0.5 * Math.sin(time * 12));
    }

    // contact damage
    b.contactCd -= dt;
    if (!p.dead && b.contactCd <= 0 && d < b.radius + 4) {
      b.contactCd = 1;
      p.takeDamage(30, 'collision', b.pos);
      _v.copy(p.pos).sub(b.pos).normalize();
      p.vel.addScaledVector(_v, 90);
    }

    if (p.dead) return;

    /* attack patterns */
    b.patT -= dt;
    const forward = _v3.set(0, 0, -1).applyQuaternion(b.quat);
    const right = TMP.v4.crossVectors(forward, UP).normalize();
    const up2 = TMP.v5.crossVectors(right, forward).normalize();

    // difficulty ramps with boss level so the first encounter is a fair fight
    const lvlK = 1 + (b.level - 1) * 0.22;

    /* --- kind 0 DREADNOUGHT: spiral barrage + aimed volley --- */
    if (b.pattern === 'spiral' || (b.kind === 0 && b.phase === 3 && b.pattern === 'volley')) {
      b.shotT -= dt;
      const rate = (b.phase === 3 ? 0.08 : 0.115) / lvlK;
      if (b.shotT <= 0) {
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
    }

    if (b.pattern === 'volley') {
      b.shotT -= dt;
      if (b.shotT <= 0 && b.volleyN > 0) {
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
        this.ctx.audio.enemyShoot();
      }
    }

    /* --- kind 1 ANNIHILATOR: shotgun cones + homing missile salvos --- */
    if (b.pattern === 'shotgun') {
      b.shotT -= dt;
      if (b.shotT <= 0 && b.volleyN > 0) {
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
        this.ctx.audio.enemyShoot();
      }
    }

    if (b.pattern === 'missiles') {
      b.shotT -= dt;
      if (b.shotT <= 0 && b.volleyN > 0) {
        b.shotT = 0.7;
        b.volleyN--;
        _v.copy(right).multiplyScalar(rand(-1, 1)).addScaledVector(up2, rand(0.3, 1)).addScaledVector(forward, 0.6).normalize();
        _v2.copy(b.pos).addScaledVector(_v, 16);
        this.ctx.proj.spawnMissile({
          pos: _v2, dir: _v, hostile: true, dmg: 22,
          speed: 70, maxSpeed: 150 + b.level * 8, turnRate: 2.0, life: 8,
        });
        this.ctx.audio.missile();
      }
    }

    /* --- kind 2 HIVE TYRANT: radial pulse + drone broods --- */
    if (b.pattern === 'pulse') {
      b.shotT -= dt;
      if (b.shotT <= 0 && b.volleyN > 0) {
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
        this.ctx.audio.enemyShoot();
      }
    }

    if (b.pattern === 'brood') {
      // one-shot summon then rest
      let n = 0;
      for (let i = 0; i < 1 + Math.min(b.phase, 2); i++) if (this.spawnEnemy('kamikaze', b.pos)) n++;
      if (this.spawnEnemy('scout', b.pos)) n++;
      if (b.phase >= 3 && this.spawnEnemy('gunship', b.pos)) n++;
      if (n > 0) this.ctx.hud.banner('母巢孵化', `× ${n}`, 1.2);
      b.pattern = 'rest';
      b.patT = Math.max(1.0, 2.4 - b.phase * 0.3);
    }

    // secondary summons for non-hive bosses (phase 2+)
    if (b.kind !== 2 && b.phase >= 2) {
      b.summonT -= dt;
      if (b.summonT <= 0) {
        b.summonT = 16;
        let n = 0;
        for (let i = 0; i < 2; i++) if (this.spawnEnemy('scout', b.pos)) n++;
        if (n > 0) this.ctx.hud.banner('侦察机增援', '', 1.2);
      }
    }

    // pattern switching: rest windows between attacks are the punish opportunity
    if (b.patT <= 0) {
      const cycles = [
        ['spiral', 'rest', 'volley', 'rest'],
        ['shotgun', 'rest', 'missiles', 'rest'],
        ['pulse', 'rest', 'brood', 'rest'],
      ];
      const cycle = cycles[b.kind];
      b.patIdx = (b.patIdx + 1) % cycle.length;
      b.pattern = cycle[b.patIdx];
      if (b.pattern === 'spiral') {
        b.patT = 3.2 + b.phase * 0.4;
      } else if (b.pattern === 'volley') {
        b.patT = 2.6;
        b.volleyN = 4 + b.phase * 2 + (b.level - 1);
        b.shotT = 0.4;
      } else if (b.pattern === 'shotgun') {
        b.patT = 3.0;
        b.volleyN = 3 + b.phase;
        b.shotT = 0.35;
      } else if (b.pattern === 'missiles') {
        b.patT = 2.8;
        b.volleyN = 1 + b.phase;
        b.shotT = 0.3;
      } else if (b.pattern === 'pulse') {
        b.patT = 3.2;
        b.volleyN = (b.phase >= 2 ? 3 : 2);
        b.shotT = 0.3;
      } else if (b.pattern === 'brood') {
        b.patT = 1; // consumed immediately above
      } else {
        // rest: core exposed, no fire - shorter at high phase/level
        b.patT = Math.max(0.8, 2.2 - b.phase * 0.3 - (b.level - 1) * 0.25);
      }
    }
  }

  /* ------------------------------ powerups ------------------------------ */
  updatePowerups(dt, time) {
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
  applySeparation(dt) {
    const n = this.list.length;
    for (let i = 0; i < n; i++) {
      const a = this.list[i];
      if (!a.active || a.isBoss) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.list[j];
        if (!b.active || b.isBoss) continue;
        const rr = a.radius + b.radius + 5;
        const dSq = a.pos.distanceToSquared(b.pos);
        if (dSq < rr * rr && dSq > 0.01) {
          _v.copy(a.pos).sub(b.pos).normalize().multiplyScalar(26 * dt);
          a.vel.add(_v);
          b.vel.sub(_v);
        }
      }
    }
  }

  /* ------------------------------ main update ------------------------------ */
  update(dt, time) {
    const p = this.ctx.player;
    if (this.state !== 'idle' && !p.dead) this.updateWaves(dt);
    this.assignTokens();

    // synchronized red pulse for all kamikaze ships
    const kamMat = getAssets('kamikaze').mats.line;
    if (!kamMat.userData.base) kamMat.userData.base = kamMat.color.clone();
    kamMat.color.copy(kamMat.userData.base).multiplyScalar(1 + 0.45 * Math.sin(time * 9));

    for (const e of this.list) {
      if (!e.active) continue;

      if (e.spawnT > 0) {
        e.spawnT -= dt;
        const s = clamp(1 - e.spawnT / 0.6, 0.05, 1);
        e.group.scale.setScalar(e.isBoss ? s : s);
        if (e.spawnT > 0.15) continue;
      } else if (e.group.scale.x !== 1) {
        e.group.scale.setScalar(1);
      }

      if (e.flashT > 0) {
        e.flashT = Math.max(0, e.flashT - dt * 5);
        const k = 1 + e.flashT * 0.14;
        if (!e.isBoss) e.group.scale.setScalar(k);
      }

      if (e.isBoss) {
        this.updateBoss(e, dt, time);
        continue;
      }

      if (p.dead) {
        // drift aimlessly after player death
        e.pos.addScaledVector(e.vel, dt);
        continue;
      }

      switch (e.type) {
        case 'scout': this.updateScout(e, dt); break;
        case 'kamikaze': this.updateKamikaze(e, dt, time); break;
        case 'gunship': this.updateGunship(e, dt); break;
        case 'heavy': this.updateHeavy(e, dt); break;
        case 'elite': this.updateElite(e, dt); break;
      }
      if (!e.active) continue; // may have detonated

      e.pos.addScaledVector(e.vel, dt);

      // engine trail
      e.trailAcc = (e.trailAcc || 0) - dt;
      if (e.trailAcc <= 0 && e.vel.lengthSq() > 120) {
        e.trailAcc = 0.05;
        _v.copy(e.vel).normalize();
        _v2.copy(e.pos).addScaledVector(_v, -e.radius * 0.9);
        _v.multiplyScalar(-10);
        this.ctx.fx.trail(_v2, _v, TRAIL_COLORS[e.type], 1.7, 0.45);
      }

      // keep inside arena
      if (e.pos.length() > 1150) {
        _v.copy(e.pos).normalize();
        e.vel.addScaledVector(_v, -30 * dt * 10);
      }

      // ship-vs-player collision
      e.hitCd -= dt;
      if (e.hitCd <= 0 && e.def.contactDmg > 0 && !p.dead) {
        const d = e.pos.distanceTo(p.pos);
        if (d < e.radius + 2.8) {
          e.hitCd = 0.7;
          p.takeDamage(e.def.contactDmg, 'collision', e.pos);
          this.damage(e, 26, e.pos, true);
          _v.copy(p.pos).sub(e.pos).normalize();
          p.vel.addScaledVector(_v, 44);
          if (e.active) e.vel.addScaledVector(_v, -30);
        }
      }
    }

    this.applySeparation(dt);
    this.updatePowerups(dt, time);
  }

  reset() {
    for (const pool of Object.values(this.pools)) {
      for (const e of pool) { e.active = false; e.group.visible = false; }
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
