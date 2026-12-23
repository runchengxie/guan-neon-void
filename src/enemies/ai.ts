// Per-type enemy AI, extracted from EnemyManager so enemies.js stays focused
// on pooling, spawning, waves, boss orchestration and powerups. These methods
// are copied verbatim and re-attached to EnemyManager.prototype via
// Object.assign in enemies.js — they remain instance methods (this === the
// manager), so they can call this.faceDir / this.aimAtPlayer / this.fireBullet
// and read this.ctx exactly as before. No behavior change.

import { rand, TMP, UP } from '../core/utils.js';
import type { EnemyEntity } from '../types/entities.js';
import type { EnemyManager } from './enemies.js';
import { _v, _v2, _v3 } from './scratch.js';

export const enemyAI = {
  /* ------------------------------ per-type AI ------------------------------ */
  updateScout(this: EnemyManager, e: EnemyEntity, dt: number) {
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
    _v.multiplyScalar(e.def!.speed);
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
  },

  updateKamikaze(this: EnemyManager, e: EnemyEntity, dt: number) {
    const p = this.ctx.player;
    const d = e.pos.distanceTo(p.pos);
    if (e.canDive) {
      this.aimAtPlayer(_v, e, 130, 0.6);
      const speed = e.def!.speed + Math.min(50, d * 0.1);
      _v.multiplyScalar(speed);
      // proximity warning while diving
      if (d < 130 && !p.dead) this.ctx.audio.kamikazeWarn();
    } else {
      // loiter outside strike range, waiting for a dive token
      _v.copy(p.pos).sub(e.pos).normalize();
      _v2.crossVectors(_v, UP).normalize().multiplyScalar(e.strafeDir);
      const approach = d > 260 ? 0.8 : d < 150 ? -1 : 0;
      _v.multiplyScalar(approach).addScaledVector(_v2, 0.9).normalize().multiplyScalar(e.def!.speed * 0.55);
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
  },

  updateGunship(this: EnemyManager, e: EnemyEntity, dt: number) {
    const p = this.ctx.player;
    const d = e.pos.distanceTo(p.pos);
    // hold range while strafing sideways; unengaged gunships stay much farther
    const near = e.canAttack ? 170 : 300;
    const far = e.canAttack ? 260 : 420;
    _v.copy(p.pos).sub(e.pos).normalize();
    _v2.crossVectors(_v, UP).normalize().multiplyScalar(e.strafeDir);
    let approach = 0;
    if (d > far) approach = 1; else if (d < near) approach = -0.8;
    _v.multiplyScalar(approach).addScaledVector(_v2, 0.7).normalize().multiplyScalar(e.def!.speed);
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
  },

  updateHeavy(this: EnemyManager, e: EnemyEntity, dt: number) {
    const p = this.ctx.player;
    const d = e.pos.distanceTo(p.pos);
    _v.copy(p.pos).sub(e.pos).normalize();
    const wantD = e.canAttack ? 300 : 430;
    const approach = d > wantD ? 1 : d < wantD * 0.66 ? -0.5 : 0.15;
    _v.multiplyScalar(approach * e.def!.speed);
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
  },

  // 精英导弹艇: keeps long range, launches homing missiles, light suppressive fire
  updateElite(this: EnemyManager, e: EnemyEntity, dt: number) {
    const p = this.ctx.player;
    const d = e.pos.distanceTo(p.pos);
    const near = e.canAttack ? 260 : 340;
    const far = e.canAttack ? 380 : 480;
    _v.copy(p.pos).sub(e.pos).normalize();
    _v2.crossVectors(_v, UP).normalize().multiplyScalar(e.strafeDir);
    let approach = 0;
    if (d > far) approach = 1; else if (d < near) approach = -0.9;
    _v.multiplyScalar(approach).addScaledVector(_v2, 0.6).normalize().multiplyScalar(e.def!.speed);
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
  },

  // 冲锋型：朝玩家全速直冲，不保持距离，靠接触高伤。
  updateCharger(this: EnemyManager, e: EnemyEntity, dt: number) {
    const p = this.ctx.player;
    if (p.dead) { e.vel.multiplyScalar(1 - Math.exp(-3 * dt)); return; }
    this.aimAtPlayer(_v, e, 160, 1.1);
    _v.multiplyScalar(e.def!.speed);
    e.vel.lerp(_v, 1 - Math.exp(-4 * dt));
    this.faceDir(e, _v.copy(e.vel).normalize(), 9, dt);
    e.group.rotateZ(dt * 3);
  },

  // 炮台型：原地不动，持续朝玩家开火（受攻击令牌约束）。
  updateTurret(this: EnemyManager, e: EnemyEntity, dt: number) {
    const p = this.ctx.player;
    const d = e.pos.distanceTo(p.pos);
    e.vel.set(0, 0, 0); // 固定炮位
    this.faceDir(e, this.aimAtPlayer(_v, e, 150), 3, dt);

    e.fireT -= dt;
    if (e.canAttack && e.fireT <= 0 && d < 560 && !p.dead) {
      e.fireT = rand(1.1, 1.8);
      // 3-way aimed burst
      this.aimAtPlayer(_v, e, 150);
      _v2.crossVectors(_v, UP).normalize();
      for (let i = -1; i <= 1; i++) {
        const a = i * 0.13;
        TMP.v5.copy(_v).addScaledVector(_v2, Math.sin(a)).normalize();
        this.fireBullet(e, TMP.v5, 150, 8, 0x39c0ff);
      }
    }
  },

  // 治疗型：缓慢游弋，给附近受伤友方回血（不攻击玩家）。
  updateHealer(this: EnemyManager, e: EnemyEntity, dt: number) {
    const p = this.ctx.player;
    const d = e.pos.distanceTo(p.pos);
    // 与玩家保持中距，避免被顺手清掉
    _v.copy(p.pos).sub(e.pos).normalize();
    _v2.crossVectors(_v, UP).normalize().multiplyScalar(e.strafeDir);
    const approach = d > 320 ? 1 : d < 200 ? -0.9 : 0;
    _v.multiplyScalar(approach).addScaledVector(_v2, 0.6).normalize().multiplyScalar(e.def!.speed);
    e.vel.lerp(_v, 1 - Math.exp(-1.4 * dt));
    this.faceDir(e, _v.copy(e.vel).lengthSq() > 1 ? _v.normalize() : _v.set(0, 0, -1), 3, dt);
    if (Math.random() < dt * 0.1) e.strafeDir *= -1;

    const healRate = (e.def!.healRate as number) || 0;
    const healRange = (e.def!.healRange as number) || 120;
    for (const ally of this.list) {
      if (!ally.active || ally.isBoss || ally === e) continue;
      if (ally.hp >= ally.maxHp) continue;
      if (ally.pos.distanceTo(e.pos) > healRange) continue;
      ally.hp = Math.min(ally.maxHp, ally.hp + healRate * dt);
    }
  },
};
