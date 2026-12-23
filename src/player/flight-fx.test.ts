import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import type { RuntimeContext } from '../types/runtime.js';
import { Player } from './player.js';

function pilot() {
  const jets: THREE.Vector3[] = [];
  const ctx = {
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(),
    input: {
      down: () => false, pressed: (code: string) => code === 'KeyV',
      consumeMouse: () => ({ dx: 0, dy: 0 }), consumeWheel: () => 0, btn: () => false,
    },
    enemies: { list: [] },
    hud: { el: { hud: { dataset: {} as DOMStringMap, removeAttribute() { delete this.dataset.cockpit; } } } },
    proj: { spawnBullet: vi.fn(() => true), spawnMissile: vi.fn(() => true), laserFrame: vi.fn() },
    audio: { shoot: vi.fn(), missile: vi.fn(), alarmTick: vi.fn(), explosion: vi.fn(), gameOver: vi.fn() },
    fx: {
      emit: ({ vel }: { vel: THREE.Vector3 }) => jets.push(vel.clone()),
      sparks: vi.fn(), flash: vi.fn(),
      explode: vi.fn(), shake: vi.fn(), ring: vi.fn(), shakeEuler: new THREE.Euler(),
    },
    game: { gameOver: vi.fn() },
  };
  return { p: new Player(ctx as unknown as RuntimeContext), ctx, jets };
}

it('pushes opposite jets on roll and both jets forward on reverse without changing velocity', () => {
  const { p, ctx, jets } = pilot();
  p.rollVel = 2;
  p.updateEngineFx(0, 0.05);
  expect(jets).toHaveLength(2);
  expect(jets[0].y * jets[1].y).toBeLessThan(0);
  p.rollVel = 0;
  ctx.input.down = () => true;
  p.updateEngineFx(1, 0.05);
  expect(jets).toHaveLength(4);
  expect(jets[2].z).toBeLessThan(0);
  expect(jets[3].z).toBeLessThan(0);
  expect(p.vel.length()).toBe(0);
});

it('cuts only one plume on critical damage and restores it after repair or reset', () => {
  const { p, ctx } = pilot();
  p.hp = 1;
  p.updateEngineFx(0, 0.016);
  const engines = p.model!.userData.engines as THREE.Mesh[];
  expect(engines.filter(e => !e.visible)).toHaveLength(1);
  expect(ctx.fx.sparks).toHaveBeenCalledOnce();
  p.updateEngineFx(0.016, 0.016);
  expect(ctx.fx.sparks).toHaveBeenCalledOnce();
  p.hp = p.maxHp;
  p.updateEngineFx(0.032, 0.016);
  expect(engines.every(e => e.visible)).toBe(true);
  p.hp = 1;
  p.updateEngineFx(2, 0.05);
  p.reset();
  expect(engines.every(e => e.visible)).toBe(true);
});

it('kicks the model only for successful shots and clears recoil on reset', () => {
  const { p, ctx } = pilot();
  const model = p.model!;
  ctx.proj.spawnBullet.mockReturnValueOnce(false);
  p.firePulse();
  expect(model.position.z).toBe(0);
  expect(ctx.fx.flash).not.toHaveBeenCalled();
  p.firePulse();
  expect(model.position.z).toBeGreaterThan(0);
  const kick = model.position.z;
  p.updateEngineFx(0.05, 0.05);
  expect(model.position.z).toBeLessThan(kick);
  p.missileVolley = 4;
  p.fireMissile();
  expect(ctx.proj.spawnMissile).toHaveBeenCalledTimes(4);
  expect(ctx.fx.flash).toHaveBeenCalledTimes(3);
  expect(model.position.z).toBeGreaterThan(kick);
  expect(p.pos.length()).toBe(0);
  p.reset();
  expect(model.position.z).toBe(0);
});

it.each(['toggle', 'reset', 'death'])('exits cockpit cleanly on %s', exit => {
  const { p, ctx } = pilot();
  const { camera } = ctx;
  const { dataset } = ctx.hud.el.hud;
  const follow = camera.position.clone();
  expect(p.ship.visible).toBe(true);
  p.ship.rotation.y = Math.PI / 2;
  p.update(1 / 60, 0);
  p.updateCamera(1 / 60);
  expect(camera.position.distanceTo(p.pos)).toBeLessThan(1.3);
  expect(camera.quaternion.angleTo(p.ship.quaternion)).toBeCloseTo(0);
  expect(p.ship.visible).toBe(false);
  expect(dataset.cockpit).toBe(String(Math.round(p.speed)));
  if (exit === 'death') p.die();
  else if (exit === 'reset') p.reset();
  else p.update(1 / 60, 0);
  p.updateCamera(1 / 60);
  expect(dataset.cockpit).toBeUndefined();
  expect(p.ship.visible).toBe(exit !== 'death');
  expect(camera.position.distanceTo(p.pos)).toBeGreaterThanOrEqual(follow.length() - 0.01);
});
