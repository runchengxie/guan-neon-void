import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import type { RuntimeContext } from '../types/runtime.js';
import { Projectiles } from './projectiles.js';

vi.mock('../core/utils.js', async (importActual) => ({
  ...await importActual<typeof import('../core/utils.js')>(),
  makeGlowTexture: () => new THREE.Texture(),
}));

const origin = new THREE.Vector3();
const forward = new THREE.Vector3(0, 0, -1);

function setup() {
  const damage = vi.fn();
  const damageAsteroid = vi.fn();
  const trail = vi.fn();
  const ctx = {
    scene: new THREE.Scene(),
    enemies: { list: [], damage, nearestTo: () => null },
    env: { asteroids: [], damageAsteroid },
    audio: { laserStart() {}, laserStop() {} },
    fx: { sparks() {}, trail },
    hud: { hit() {} },
  };
  const shots = new Projectiles(ctx as unknown as RuntimeContext);
  return { shots, damage, damageAsteroid, trail };
}

it('tracks the nearest laser contact between ticks while preserving piercing damage', () => {
  const { shots, damage, damageAsteroid } = setup();
  const enemy = { pos: new THREE.Vector3(0, 0, -80), radius: 5, active: true };
  const rock = { group: new THREE.Group(), radius: 4, active: true };
  rock.group.position.z = -30;
  Object.assign(shots.ctx.enemies, { list: [enemy] });
  Object.assign(shots.ctx.env, { asteroids: [rock] });
  shots.laserFrame(true, origin, forward, 100, 0.01);
  expect(shots.laserGlow.visible).toBe(true);
  expect(shots.laserGlow.position.z).toBeCloseTo(-26);
  expect(damage).toHaveBeenCalledWith(enemy, 9, enemy.pos, true);
  expect(damageAsteroid).toHaveBeenCalledWith(rock, 9, rock.group.position);
  rock.group.position.z = -31;
  shots.laserFrame(true, origin, forward, 100, 0.01);
  expect(shots.laserGlow.position.z).toBeCloseTo(-27);
  shots.laserFrame(true, origin, new THREE.Vector3(1, 0, 0), 100, 0.01);
  expect(shots.laserGlow.visible).toBe(false);
  expect(damage).toHaveBeenCalledTimes(1);
  expect(damageAsteroid).toHaveBeenCalledTimes(1);
  shots.reset();
  expect(shots.laserGroup.visible).toBe(false);
});

it('retains hostile shot color and direction after a swap delete', () => {
  const { shots } = setup();
  const dir = new THREE.Vector3(1, 0, 0);
  shots.spawnBullet({ pos: origin, dir: forward });
  shots.spawnBullet({ pos: origin, dir, color: 0xff2040, isPlayer: false });
  shots.killBullet(0);
  shots.writeBulletInstances();
  expect(shots.mesh.count).toBe(1);
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  shots.mesh.getMatrixAt(0, matrix);
  shots.mesh.getColorAt(0, color);
  expect(color.r).toBeGreaterThan(color.g);
  expect(color.g).toBeGreaterThan(color.b);
  expect(new THREE.Vector3(0, 0, 1).transformDirection(matrix).dot(dir)).toBeCloseTo(1);
  expect(shots.mesh.geometry.groups).toHaveLength(0);
});

it('emits a short trail aft of the missile without displacing the fuse', () => {
  const { shots, trail } = setup();
  shots.spawnMissile({ pos: origin, dir: forward });
  shots.updateMissiles(0.01);
  const missile = shots.missiles[0];
  expect(missile.pos.z).toBeCloseTo(-0.926);
  expect(trail.mock.calls[0][0].z).toBeGreaterThan(missile.pos.z);
  expect(trail.mock.calls[0][4]).toBeLessThan(0.5);
});

it('ignores receding missiles for carrier defense without changing normal threat lookup', () => {
  const { shots } = setup();
  shots.spawnMissile({ pos: new THREE.Vector3(0, 0, -30), dir: forward, hostile: true });
  shots.spawnMissile({ pos: new THREE.Vector3(0, 0, 90), dir: forward, hostile: true });
  expect(shots.nearestHostileMissile(origin, 180)).toBe(shots.missiles[0]);
  expect(shots.nearestHostileMissile(origin, 180, true)).toBe(shots.missiles[1]);
  shots.flares[0].active = true;
  shots.missiles[1].flareLock = shots.flares[0];
  expect(shots.nearestHostileMissile(origin, 180, true)).toBeNull();
});

it('disarms carrier missiles if a marked fighter slot is reused', () => {
  const { shots, damage } = setup();
  const enemy = { pos: new THREE.Vector3(0, 0, -40), spawnT: 0, hp: 30, radius: 2, active: true };
  Object.assign(shots.ctx.enemies, { list: [enemy] });
  Object.assign(shots.ctx, { player: { support: { active: true } } });
  shots.spawnMissile({ pos: origin, dir: forward, target: shots.ctx.enemies.list[0], carrier: true });
  enemy.spawnT = 0.6;
  shots.updateMissiles(0.05);
  expect(shots.missiles[0].active).toBe(false);
  expect(shots.missiles[0].mesh.visible).toBe(false);
  expect(damage).not.toHaveBeenCalled();
});

it('sweeps fast carrier missiles through their lock and clears attribution on pool reuse', () => {
  const { shots, damage } = setup();
  const enemy = { pos: new THREE.Vector3(0, 0, -310), spawnT: 0, hp: 30, radius: 2, active: true };
  Object.assign(shots.ctx.enemies, { list: [enemy] });
  Object.assign(shots.ctx, { player: { support: { active: true } } });
  Object.assign(shots.ctx.audio, { explosion: vi.fn() });
  Object.assign(shots.ctx.fx, { explode: vi.fn() });
  shots.spawnMissile({ pos: origin, dir: forward, target: shots.ctx.enemies.list[0],
    carrier: true, speed: 900, maxSpeed: 900 });
  for (let i = 0; i < 8; i++) shots.updateMissiles(0.05);
  expect(damage).toHaveBeenCalledOnce();
  expect(damage).toHaveBeenLastCalledWith(enemy, 42, enemy.pos, 'carrier');
  shots.spawnMissile({ pos: enemy.pos, dir: forward });
  shots.explodeMissile(shots.missiles[0]);
  expect(damage).toHaveBeenLastCalledWith(enemy, 42, enemy.pos, true);
});

it('places the hotspot at the entry surface even when the center is beyond laser range', () => {
  const { shots, damage } = setup();
  const enemy = { pos: new THREE.Vector3(0, 0, -903), radius: 5, active: true };
  Object.assign(shots.ctx.enemies, { list: [enemy] });
  shots.laserFrame(true, origin, forward, 100, 0.1);
  expect(shots.laserGlow.position.z).toBeCloseTo(-898);
  enemy.pos.z = -907;
  shots.laserFrame(true, origin, forward, 100, 0.1);
  expect(shots.laserGlow.visible).toBe(false);
  expect(damage).toHaveBeenCalledTimes(1);
});

it('shares one fading tracer across the bullet pool and reuses it on reset', () => {
  const { shots } = setup();
  const mesh = shots.mesh;
  const pos = mesh.geometry.getAttribute('position');
  const color = mesh.geometry.getAttribute('color');
  let head = 0;
  let tail = 0;
  for (let i = 1; i < pos.count; i++) {
    if (pos.getZ(i) > pos.getZ(head)) head = i;
    if (pos.getZ(i) < pos.getZ(tail)) tail = i;
  }
  expect(pos.getZ(tail)).toBeLessThan(-pos.getZ(head));
  expect(color.getW(head)).toBe(1);
  expect(color.getW(tail)).toBe(0);
  const shot = { pos: origin, dir: forward };
  for (let i = 0; i < 640; i++) shots.spawnBullet(shot);
  expect(shots.spawnBullet(shot)).toBe(false);
  shots.writeBulletInstances();
  expect(mesh.count).toBe(640);
  shots.reset();
  expect(mesh.count).toBe(0);
  expect(shots.mesh).toBe(mesh);
});
