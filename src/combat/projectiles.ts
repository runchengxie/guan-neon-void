import * as THREE from 'three';
import { clamp, makeGlowTexture, neon, TMP } from '../core/utils.js';
import { createMissileMesh } from '../models/ships.js';
import type { Player } from '../player/player';
import type {
  BossEntity,
  EnemyEntity,
  Flare,
  MissileSlot,
  SpawnBulletOptions,
  SpawnMissileOptions,
} from '../types/entities';
import type { RuntimeContext } from '../types/runtime';
import { raySphereHit, segmentSphereHit } from './collision';
import { turnDirectionToward } from './homing';

const MAX_BULLETS = 640;
const MAX_MISSILES = 36;
type Missile = MissileSlot & { carrier?: boolean };

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const Z_AXIS = new THREE.Vector3(0, 0, 1);

// A single tapered tracer, oriented along local +Z. Alpha falls toward the tail.
function tracer() {
  const profile = [[0, 0.3, 1], [0.55, 0, 0.8], [0.33, -0.22, 1], [0.2, -0.52, 0.54], [0, -1.9, 0]];
  const rings = profile.length - 1;
  const geo = new THREE.CylinderGeometry(1, 1, 1, 5, rings, true);
  geo.clearGroups();
  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const [r, z, alpha] = profile[Math.round((0.5 - pos.getY(i)) * rings)];
    pos.setXYZ(i, r * pos.getX(i), -r * pos.getZ(i), z);
    colors.set([1, 1, 1, alpha], 4 * i);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
  });
  mat.onBeforeCompile = shader => {
    // At point-blank range a full-width tracer would hide the target.
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
#include <begin_vertex>
float distanceToEye = length(cameraPosition - instanceMatrix[3].xyz);
transformed.xy *= .35 + .65 * smoothstep(4.,50.,distanceToEye);
`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
#include <color_fragment>
diffuseColor.rgb += vec3(1.35) * smoothstep(.84, 1., diffuseColor.a);
`);
  };
  return new THREE.InstancedMesh(geo, mat, MAX_BULLETS);
}

const LASER_RANGE = 900;
function contact(origin: THREE.Vector3, dir: THREE.Vector3, center: THREE.Vector3, radius: number) {
  const t = raySphereHit(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z,
    center.x, center.y, center.z, radius + 1.5, LASER_RANGE);
  if (t < 0) return -1;
  // The hit test returns the closest point on the segment. Light the entry
  // surface instead, retaining the same tolerance for grazing hits.
  const along = _v2.subVectors(center, origin).dot(dir);
  const offsetSq = _v2.addScaledVector(dir, -along).lengthSq();
  return clamp(along - Math.sqrt(Math.max(0, radius * radius - offsetSq)), 0, LASER_RANGE);
}

// All bullets (player + enemy) live in one InstancedMesh: one draw call.
export class Projectiles {
  ctx: RuntimeContext;
  mesh: THREE.InstancedMesh;
  n: number;
  bPos: Float32Array;
  bVel: Float32Array;
  bLife: Float32Array;
  bDmg: Float32Array;
  bRadius: Float32Array;
  bIsPlayer: Uint8Array;
  bIsAlly: Uint8Array; // companion shots: hit enemies, no score
  bScale: Float32Array;
  bKind: Uint8Array; // 0 = tracer, 1 = beam (thin/long)
  missiles: Missile[];
  flares: Flare[];
  laserGroup: THREE.Group;
  laserCore: THREE.Mesh;
  laserOuter: THREE.Mesh;
  laserGlow: THREE.Sprite;
  laserTick: number;
  laserOn: boolean;

  constructor(ctx: RuntimeContext) {
    this.ctx = ctx;
    const scene = ctx.scene;

    /* ---- bullets ---- */
    this.mesh = tracer();
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // allocate instanceColor buffer
    for (let i = 0; i < MAX_BULLETS; i++) this.mesh.setColorAt(i, TMP.c1.setRGB(1, 1, 1));
    this.mesh.count = 0;
    scene.add(this.mesh);

    this.n = 0;
    this.bPos = new Float32Array(MAX_BULLETS * 3);
    this.bVel = new Float32Array(MAX_BULLETS * 3);
    this.bLife = new Float32Array(MAX_BULLETS);
    this.bDmg = new Float32Array(MAX_BULLETS);
    this.bRadius = new Float32Array(MAX_BULLETS);
    this.bIsPlayer = new Uint8Array(MAX_BULLETS);
    this.bIsAlly = new Uint8Array(MAX_BULLETS); // companion shots: hit enemies, no score
    this.bScale = new Float32Array(MAX_BULLETS);
    this.bKind = new Uint8Array(MAX_BULLETS); // 0 = tracer, 1 = beam (thin/long)

    /* ---- missiles ---- */
    this.missiles = [];
    for (let i = 0; i < MAX_MISSILES; i++) {
      const mesh = createMissileMesh();
      mesh.visible = false;
      scene.add(mesh);
      this.missiles.push({
        mesh, pos: mesh.position, dir: new THREE.Vector3(), speed: 0,
        target: null, life: 0, active: false, trailAcc: 0, arm: 0,
        hostile: false, flareLock: null, maxSpeed: 0, turnRate: 0, dmg: 0,
      });
    }

    /* ---- flares (countermeasures) ---- */
    this.flares = [];
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.SpriteMaterial({
        map: makeGlowTexture(64), color: neon(0xffb040, 2),
        blending: THREE.AdditiveBlending, depthWrite: false,
        toneMapped: false, transparent: true,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      scene.add(sprite);
      this.flares.push({ sprite, mat, pos: sprite.position, vel: new THREE.Vector3(), life: 0, active: false });
    }

    /* ---- laser beam ---- */
    this.laserGroup = new THREE.Group();
    const coreGeo = new THREE.CylinderGeometry(0.095, 0.095, 1, 6, 1, true);
    coreGeo.rotateX(-Math.PI / 2);
    coreGeo.translate(0, 0, -0.5); // origin at start, extends along -Z
    const outerGeo = coreGeo.clone();
    this.laserCore = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({
      color: neon(0xccffff, 3), toneMapped: false, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.laserOuter = new THREE.Mesh(outerGeo, new THREE.MeshBasicMaterial({
      color: neon(0x00f6ff, 1.6), toneMapped: false, transparent: true, opacity: 0.3,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.laserOuter.scale.set(3.4, 3.4, 1);
    this.laserGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture(64), color: neon(0x00f6ff, 2), blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false,
    }));
    this.laserGlow.visible = false;
    this.laserGroup.add(this.laserCore, this.laserOuter, this.laserGlow);
    this.laserGroup.visible = false;
    this.laserGroup.frustumCulled = false;
    this.laserCore.frustumCulled = false;
    this.laserOuter.frustumCulled = false;
    scene.add(this.laserGroup);
    this.laserTick = 0;
    this.laserOn = false;
  }

  /* ---------------- bullets ---------------- */
  spawnBullet({ pos, dir, speed = 300, dmg = 6, radius = 1.8, life = 2.4, color = 0x00f6ff, colorIntensity = 2.4, isPlayer = true, ally = false, scale = 1, kind = 'bullet' }: SpawnBulletOptions): boolean {
    if (this.n >= MAX_BULLETS) {
      this.ctx.metrics?.recordPoolMiss('bullets');
      return false;
    }
    const i = this.n++;
    this.bPos[i * 3] = pos.x; this.bPos[i * 3 + 1] = pos.y; this.bPos[i * 3 + 2] = pos.z;
    this.bVel[i * 3] = dir.x * speed; this.bVel[i * 3 + 1] = dir.y * speed; this.bVel[i * 3 + 2] = dir.z * speed;
    this.bLife[i] = life;
    this.bDmg[i] = dmg;
    this.bRadius[i] = radius;
    this.bIsPlayer[i] = isPlayer ? 1 : 0;
    this.bIsAlly[i] = ally ? 1 : 0;
    this.bScale[i] = scale;
    this.bKind[i] = kind === 'beam' ? 1 : 0;
    TMP.c1.setHex(color);
    if (!isPlayer) TMP.c1.setRGB(1, 0.17 + TMP.c1.g * 0.32, 0.02 + TMP.c1.b * 0.12);
    TMP.c1.multiplyScalar(colorIntensity);
    this.mesh.setColorAt(i, TMP.c1);
    this.mesh.instanceColor!.needsUpdate = true;
    return true;
  }

  killBullet(i: number): void {
    const n = --this.n;
    if (i !== n) {
      this.bPos[i * 3] = this.bPos[n * 3]; this.bPos[i * 3 + 1] = this.bPos[n * 3 + 1]; this.bPos[i * 3 + 2] = this.bPos[n * 3 + 2];
      this.bVel[i * 3] = this.bVel[n * 3]; this.bVel[i * 3 + 1] = this.bVel[n * 3 + 1]; this.bVel[i * 3 + 2] = this.bVel[n * 3 + 2];
      this.bLife[i] = this.bLife[n];
      this.bDmg[i] = this.bDmg[n];
      this.bRadius[i] = this.bRadius[n];
      this.bIsPlayer[i] = this.bIsPlayer[n];
      this.bIsAlly[i] = this.bIsAlly[n];
      this.bScale[i] = this.bScale[n];
      this.bKind[i] = this.bKind[n];
      const ic = this.mesh.instanceColor!.array;
      ic[i * 3] = ic[n * 3]; ic[i * 3 + 1] = ic[n * 3 + 1]; ic[i * 3 + 2] = ic[n * 3 + 2];
      this.mesh.instanceColor!.needsUpdate = true;
    }
  }

  /* ---------------- missiles ---------------- */
  // hostile=true: enemy missile hunting the player; can be spoofed by flares,
  // out-turned with hard maneuvers, or shot down by player fire
  spawnMissile({ pos, dir, target = null, dmg = 42, hostile = false, speed = 90, maxSpeed = 230, turnRate = 3.4, life = 6, carrier = false }: SpawnMissileOptions & { carrier?: boolean }): boolean {
    let slot: Missile | null = null;
    for (const ms of this.missiles) if (!ms.active) { slot = ms; break; }
    if (!slot) {
      this.ctx.metrics?.recordPoolMiss('missiles');
      return false;
    }
    slot.active = true;
    slot.mesh.visible = true;
    slot.pos.copy(pos);
    slot.dir.copy(dir);
    slot.speed = speed;
    slot.maxSpeed = maxSpeed;
    slot.turnRate = turnRate;
    slot.hostile = hostile;
    slot.carrier = carrier;
    slot.target = target;
    slot.flareLock = null;
    slot.life = life;
    slot.dmg = dmg;
    slot.trailAcc = 0;
    slot.arm = hostile ? 0.6 : 0.25;
    return true;
  }

  explodeMissile(ms: Missile): void {
    ms.active = false;
    ms.mesh.visible = false;
    const { fx, audio, enemies, player } = this.ctx;
    fx.explode(ms.pos, ms.hostile ? 0xff5030 : 0xffa030, 1.15);
    audio.explosion(0.35);
    if (ms.hostile) {
      if (!player.dead) {
        const d = player.pos.distanceTo(ms.pos);
        if (d < 22) player.takeDamage(ms.dmg * clamp(1 - d / 40, 0.4, 1), 'missile', ms.pos);
        if (d < 34) {
          _v.copy(player.pos).sub(ms.pos).normalize();
          player.vel.addScaledVector(_v, 40);
        }
      }
      return;
    }
    // player missile: AOE vs enemies
    for (const e of enemies.list as (EnemyEntity | BossEntity)[]) {
      if (!e.active) continue;
      const d = e.pos.distanceTo(ms.pos);
      if (d < 22 + e.radius) {
        enemies.damage(e, ms.dmg * clamp(1 - d / 46, 0.35, 1), ms.pos, ms.carrier ? 'carrier' : true);
      }
    }
  }

  /* ---------------- flares ---------------- */
  launchFlares(player: Player): void {
    const back = _v.copy(player.forward).negate();
    let n = 0;
    for (const f of this.flares) {
      if (f.active) continue;
      f.active = true;
      f.sprite.visible = true;
      f.pos.copy(player.pos).addScaledVector(back, 3);
      f.vel.copy(player.vel).multiplyScalar(0.35)
        .addScaledVector(back, 18 + n * 6)
        .add(_v2.randomDirection().multiplyScalar(11));
      f.life = 2.6;
      if (++n >= 4) break;
    }
    this.ctx.fx.ring(player.pos, 0xffb040, 1.5, 9, 0.3);
  }

  nearestFlare(pos: THREE.Vector3, maxDist: number): Flare | null {
    let best: Flare | null = null;
    let bd = maxDist * maxDist;
    for (const f of this.flares) {
      if (!f.active) continue;
      const d = f.pos.distanceToSquared(pos);
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  /* ---------------- laser ---------------- */
  // dir: normalized world direction. Damages every sphere on the segment (piercing)
  laserFrame(active: boolean, origin: THREE.Vector3, dir: THREE.Vector3 | null, dps: number, dt: number): void {
    if (!active || !dir) {
      if (this.laserOn) {
        this.laserOn = false;
        this.laserGlow.visible = false;
        this.laserGroup.visible = false;
        this.ctx.audio.laserStop();
      }
      return;
    }
    if (!this.laserOn) {
      this.laserOn = true;
      this.laserGroup.visible = true;
      this.ctx.audio.laserStart();
    }
    this.laserGroup.position.copy(origin);
    _q.setFromUnitVectors(Z_AXIS, _v2.copy(dir).negate());
    this.laserGroup.quaternion.copy(_q);
    const pulse = 1 + 0.18 * Math.sin(performance.now() * 0.06);
    this.laserCore.scale.set(pulse, pulse, LASER_RANGE);
    this.laserOuter.scale.set(3.4 * pulse, 3.4 * pulse, LASER_RANGE);
    this.laserTick -= dt;
    const tick = this.laserTick <= 0;
    if (tick) this.laserTick = 0.09;
    // Track the beam each frame. Only damage ticks emit sparks and score hits.
    let nearest = Infinity;
    for (const e of this.ctx.enemies.list as (EnemyEntity | BossEntity)[]) {
      if (!e.active) continue;
      const hit = contact(origin, dir, e.pos, e.radius);
      if (hit < 0) continue;
      nearest = Math.min(nearest, hit);
      if (tick) {
        this.ctx.enemies.damage(e, dps * 0.09, e.pos, true);
        this.ctx.fx.sparks(_v2.copy(origin).addScaledVector(dir, hit), 0x00f6ff, 3);
        this.ctx.hud.hit();
      }
    }
    for (const a of this.ctx.env.asteroids ?? []) {
      if (!a.active) continue;
      const hit = contact(origin, dir, a.group.position, a.radius);
      if (hit < 0) continue;
      nearest = Math.min(nearest, hit);
      if (tick) this.ctx.env.damageAsteroid(a, dps * 0.09, a.group.position);
    }
    this.laserGlow.visible = nearest < Infinity;
    if (this.laserGlow.visible) {
      this.laserGlow.position.z = -nearest;
      this.laserGlow.scale.setScalar(pulse * Math.min(18, 1.8 + nearest * 0.055));
    }
  }

  /* ---------------- nova ---------------- */
  novaBlast(pos: THREE.Vector3): void {
    const { enemies, env } = this.ctx;
    const R = 250;
    for (const e of enemies.list as (EnemyEntity | BossEntity)[]) {
      if (!e.active) continue;
      const d = e.pos.distanceTo(pos);
      if (d < R + e.radius) {
        _v.copy(e.pos).sub(pos).normalize();
        e.vel.addScaledVector(_v, 170);
        enemies.damage(e, (e.isBoss ? 120 : 75) * clamp(1 - d / (R * 1.6), 0.4, 1), e.pos, true);
      }
    }
    for (const a of env.asteroids ?? []) {
      if (!a.active) continue;
      if (a.group.position.distanceTo(pos) < R) env.damageAsteroid(a, 300, a.group.position);
    }
    // wipe enemy bullets caught in the wave
    for (let i = this.n - 1; i >= 0; i--) {
      if (this.bIsPlayer[i]) continue;
      _v.set(this.bPos[i * 3], this.bPos[i * 3 + 1], this.bPos[i * 3 + 2]);
      if (_v.distanceTo(pos) < R * 1.1) this.killBullet(i);
    }
  }

  /* ---------------- update ---------------- */
  update(dt: number): void {
    this.updateBullets(dt);
    this.writeBulletInstances();
    this.updateMissiles(dt);
    this.updateFlares(dt);
  }

  /* bullets (swept segment collision - fast bullets must not tunnel) */
  updateBullets(dt: number): void {
    const pp = this.ctx.player.pos;
    for (let i = this.n - 1; i >= 0; i--) {
      this.bLife[i] -= dt;
      const ox = this.bPos[i * 3], oy = this.bPos[i * 3 + 1], oz = this.bPos[i * 3 + 2];
      const sx = this.bVel[i * 3] * dt, sy = this.bVel[i * 3 + 1] * dt, sz = this.bVel[i * 3 + 2] * dt;
      this.bPos[i * 3] += sx;
      this.bPos[i * 3 + 1] += sy;
      this.bPos[i * 3 + 2] += sz;
      const px = this.bPos[i * 3], py = this.bPos[i * 3 + 1], pz = this.bPos[i * 3 + 2];
      let dead = this.bLife[i] <= 0;

      if (!dead) {
        const dxp = px - pp.x, dyp = py - pp.y, dzp = pz - pp.z;
        const distPlayerSq = dxp * dxp + dyp * dyp + dzp * dzp;
        if (distPlayerSq > 1500 * 1500) dead = true;
        else if (this.bIsPlayer[i]) dead = this.collidePlayerBullet(i, ox, oy, oz, sx, sy, sz);
        else dead = this.collideEnemyBullet(i, ox, oy, oz, sx, sy, sz);
      }

      if (dead) this.killBullet(i);
    }
  }

  // player bullet vs enemies, hostile missiles and asteroids; true = consumed
  collidePlayerBullet(i: number, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number): boolean {
    return this.bulletVsEnemies(i, ox, oy, oz, sx, sy, sz)
      || this.bulletVsMissiles(i, ox, oy, oz, sx, sy, sz)
      || this.bulletVsAsteroids(i, ox, oy, oz, sx, sy, sz);
  }

  bulletVsEnemies(i: number, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number): boolean {
    const { enemies, fx, hud } = this.ctx;
    const r0 = this.bRadius[i];
    for (const e of enemies.list as (EnemyEntity | BossEntity)[]) {
      if (!e.active || e.spawnT > 0.25) continue;
      const t = segmentSphereHit(ox, oy, oz, sx, sy, sz, e.pos.x, e.pos.y, e.pos.z, r0 + e.radius);
      if (t < 0) continue;
      _v.set(ox + sx * t, oy + sy * t, oz + sz * t);
      const isAlly = !!this.bIsAlly[i];
      enemies.damage(e, this.bDmg[i], _v, !isAlly); // ally shots don't grant score
      fx.sparks(_v, isAlly ? 0x39ffa0 : 0x00f6ff, 4);
      if (!isAlly) hud.hit(); // only the player's own shots flash the hitmarker
      return true;
    }
    return false;
  }

  // hostile missiles can be shot down
  bulletVsMissiles(i: number, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number): boolean {
    const r0 = this.bRadius[i];
    for (const ms of this.missiles) {
      if (!ms.active || !ms.hostile) continue;
      const t = segmentSphereHit(ox, oy, oz, sx, sy, sz, ms.pos.x, ms.pos.y, ms.pos.z, r0 + 2.2);
      if (t < 0) continue;
      ms.active = false;
      ms.mesh.visible = false;
      this.ctx.fx.explode(ms.pos, 0xff5030, 0.7);
      this.ctx.audio.explosion(0.1);
      this.ctx.game.addScore(50);
      this.ctx.hud.hit();
      return true;
    }
    return false;
  }

  bulletVsAsteroids(i: number, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number): boolean {
    const env = this.ctx.env;
    const r0 = this.bRadius[i];
    for (const a of env.asteroids ?? []) {
      if (!a.active) continue;
      const c = a.group.position;
      const t = segmentSphereHit(ox, oy, oz, sx, sy, sz, c.x, c.y, c.z, r0 + a.radius);
      if (t < 0) continue;
      _v.set(ox + sx * t, oy + sy * t, oz + sz * t);
      env.damageAsteroid(a, this.bDmg[i], _v);
      return true;
    }
    return false;
  }

  collideEnemyBullet(i: number, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number): boolean {
    const player = this.ctx.player;
    if (player.dead) return false;
    const pp = player.pos;
    const t = segmentSphereHit(ox, oy, oz, sx, sy, sz, pp.x, pp.y, pp.z, this.bRadius[i] + 2.5);
    if (t < 0) return false;
    _v.set(ox - sx * 20, oy - sy * 20, oz - sz * 20); // approx shooter direction
    player.takeDamage(this.bDmg[i], 'bullet', _v);
    return true;
  }

  writeBulletInstances(): void {
    for (let i = 0; i < this.n; i++) {
      _v.set(this.bVel[i * 3], this.bVel[i * 3 + 1], this.bVel[i * 3 + 2]).normalize();
      _q.setFromUnitVectors(Z_AXIS, _v);
      const sc = this.bScale[i];
      if (this.bKind[i] === 1) {
        _s.set(sc * 0.4, sc * 0.4, sc * 7);
      } else if (!this.bIsPlayer[i]) {
        _s.set(sc * 1.35, sc * 1.35, sc * 1.8);
      } else {
        _s.set(sc, sc, sc * 3.6);
      }
      _v2.set(this.bPos[i * 3], this.bPos[i * 3 + 1], this.bPos[i * 3 + 2]);
      _m.compose(_v2, _q, _s);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  updateMissiles(dt: number): void {
    const fx = this.ctx.fx;
    for (const ms of this.missiles) {
      if (!ms.active) continue;
      // Do not let the player missile's automatic reacquisition select an
      // unmarked enemy, or a new fighter reusing the previous target's slot.
      if (ms.carrier && (!this.ctx.player.support.active || !ms.target?.active ||
        ms.target.hp <= 0 || ms.target.spawnT > 0.15)) {
        ms.active = false;
        ms.mesh.visible = false;
        continue;
      }
      ms.life -= dt;
      ms.arm -= dt;
      if (ms.life <= 0) { this.explodeMissile(ms); continue; }

      /* steer with a hard turn-rate limit - hard maneuvers can out-turn it */
      const aim = this.missileAim(ms);
      if (aim) {
        _v.copy(aim).sub(ms.pos).normalize();
        turnDirectionToward(ms.dir, _v, ms.turnRate * dt);
      }
      ms.speed = Math.min(ms.maxSpeed, ms.speed + 260 * dt);
      // Long-range carrier missiles can cross a fighter in a single frame.
      if (ms.carrier && ms.target) {
        const p = ms.pos, d = ms.dir, c = ms.target.pos, step = ms.speed * dt;
        const t = segmentSphereHit(p.x, p.y, p.z, d.x * step, d.y * step, d.z * step, c.x, c.y, c.z, ms.target.radius + 6);
        if (t >= 0) {
          p.addScaledVector(d, t * step);
          this.explodeMissile(ms);
          continue;
        }
      }
      ms.pos.addScaledVector(ms.dir, ms.speed * dt);
      _q.setFromUnitVectors(Z_AXIS, _v.copy(ms.dir).negate());
      ms.mesh.quaternion.copy(_q);
      // trail
      ms.trailAcc -= dt;
      if (ms.trailAcc <= 0) {
        ms.trailAcc = 0.016;
        fx.trail(_v2.copy(ms.pos).addScaledVector(ms.dir, -1), _v.copy(ms.dir).multiplyScalar(-18),
          ms.hostile ? 0xff5030 : 0xffbe58, 2.25, 0.23);
      }
      if (ms.arm <= 0) this.missileFuse(ms);
    }
  }

  /* pick the missile's steering point */
  missileAim(ms: MissileSlot): THREE.Vector3 | null {
    const { enemies, player } = this.ctx;
    if (ms.hostile) {
      // flares within range spoof the seeker head
      if (ms.flareLock && (!ms.flareLock.active)) ms.flareLock = null;
      if (!ms.flareLock) ms.flareLock = this.nearestFlare(ms.pos, 240);
      if (ms.flareLock) return ms.flareLock.pos;
      return player.dead ? null : player.pos;
    }
    if (ms.target && (!ms.target.active)) ms.target = null;
    if (!ms.target) ms.target = enemies.nearestTo(ms.pos, 700);
    return ms.target ? ms.target.pos : null;
  }

  /* proximity fuse */
  missileFuse(ms: MissileSlot): void {
    const { enemies, player } = this.ctx;
    if (ms.hostile) {
      if (ms.flareLock && ms.pos.distanceTo(ms.flareLock.pos) < 7) {
        ms.flareLock.active = false;
        ms.flareLock.sprite.visible = false;
        this.explodeMissile(ms);
        return;
      }
      if (!player.dead && ms.pos.distanceTo(player.pos) < 6.5) {
        this.explodeMissile(ms);
      }
      return;
    }
    for (const e of enemies.list as (EnemyEntity | BossEntity)[]) {
      if (!e.active) continue;
      if (ms.pos.distanceTo(e.pos) < e.radius + 6) { this.explodeMissile(ms); break; }
    }
  }

  updateFlares(dt: number): void {
    const fx = this.ctx.fx;
    for (const f of this.flares) {
      if (!f.active) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.active = false;
        f.sprite.visible = false;
        continue;
      }
      f.vel.multiplyScalar(Math.max(0, 1 - 1.1 * dt));
      f.pos.addScaledVector(f.vel, dt);
      const a = clamp(f.life / 2.6, 0, 1);
      f.mat.opacity = a * (0.72 + 0.28 * Math.sin(f.life * 43));
      f.sprite.scale.setScalar(2 + a * 1.6);
      if (Math.random() < dt * 22) {
        fx.trail(f.pos, _v.set(0, 0, 0), 0xffb040, 1.4, 0.3);
      }
    }
  }

  nearestHostileMissile(pos: THREE.Vector3, maxDist: number = Infinity, incomingOnly = false): MissileSlot | null {
    let best: MissileSlot | null = null;
    let bd = maxDist * maxDist;
    for (const ms of this.missiles) {
      if (!ms.active || !ms.hostile) continue;
      if (incomingOnly && (ms.flareLock?.active || _v.subVectors(pos, ms.pos).dot(ms.dir) <= 0)) continue;
      const d = ms.pos.distanceToSquared(pos);
      if (d < bd) { bd = d; best = ms; }
    }
    return best;
  }

  reset(): void {
    this.n = 0;
    this.mesh.count = 0;
    for (const ms of this.missiles) { ms.active = false; ms.mesh.visible = false; }
    for (const f of this.flares) { f.active = false; f.sprite.visible = false; }
    this.laserOn = false;
    this.laserGlow.visible = false;
    this.laserGroup.visible = false;
  }
}
