import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { steerDelta } from '../input/control-mode.js';
import type { RuntimeContext } from '../types/runtime.js';
import { Player } from './player.js';

afterEach(() => vi.unstubAllGlobals());

function pilot() {
  const jets: THREE.Vector3[] = [];
  const origins: THREE.Vector3[] = [];
  let particles = 0;
  const ctx = {
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(),
    input: {
      down: () => false, pressed: (code: string) => code === 'KeyV',
      consumeMouse: () => ({ dx: 0, dy: 0 }), consumeWheel: () => 0, btn: () => false,
    },
    enemies: { list: [] },
    hud: { el: { hud: { dataset: {} as DOMStringMap, removeAttribute() { delete this.dataset.cockpit; } } } },
    proj: { spawnBullet: vi.fn((_shot: { pos: THREE.Vector3; dir: THREE.Vector3 }) => true), spawnMissile: vi.fn(() => true), laserFrame: vi.fn() },
    audio: { shoot: vi.fn(), missile: vi.fn(), alarmTick: vi.fn(), explosion: vi.fn(), gameOver: vi.fn() },
    fx: {
      emit: ({ pos, vel, count }: { pos: THREE.Vector3; vel: THREE.Vector3; count: number }) => {
        jets.push(vel.clone());
        origins.push(pos.clone());
        particles += count;
      },
      sparks: vi.fn(), flash: vi.fn(),
      explode: vi.fn(), shake: vi.fn(), ring: vi.fn(), shakeEuler: new THREE.Euler(),
    },
    game: { gameOver: vi.fn() },
  };
  return { p: new Player(ctx as unknown as RuntimeContext), ctx, jets, origins, particles: () => particles };
}

it.each(['interceptor', 'striker', 'phantom'])('matches mouse steering torque on %s', variant => {
  for (const [dx, dy] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) {
    const { p, ctx, jets, origins } = pilot();
    p.configure(variant, 0xffffff);
    p.vel.set(0, 0, -34);
    ctx.input.consumeMouse = () => ({ dx, dy });
    p.updateRotation(1 / 60);
    p.updateEngineFx(0, 1 / 60);
    expect(jets).toHaveLength(2);
    const torque = new THREE.Vector3();
    jets.forEach((v, i) => {
      torque.add(origins[i].sub(p.pos).cross(v.sub(p.vel).negate()));
    });
    expect(torque.x * dy + torque.y * dx).toBeLessThan(0);
  }
});

it('shows half-stick turns at 120 Hz without exceeding four particles per 30 Hz burst', () => {
  const { p, ctx, jets, particles } = pilot();
  const dt = 1 / 120;
  ctx.input.consumeMouse = () => ({ dx: steerDelta(0.5, dt), dy: 0 });
  for (let i = 0; i < 120; i++) {
    p.updateRotation(dt);
    p.updateEngineFx(i * dt, dt);
  }
  expect(jets.length).toBeGreaterThan(40);
  expect(particles()).toBeLessThanOrEqual(120);
});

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
  const frame = ctx.scene.children.find(child => child instanceof THREE.InstancedMesh);
  expect(frame?.visible).toBe(true);
  if (exit === 'death') p.die();
  else if (exit === 'reset') p.reset();
  else p.update(1 / 60, 0);
  p.updateCamera(1 / 60);
  expect(dataset.cockpit).toBeUndefined();
  expect(frame?.visible).toBe(false);
  expect(p.ship.visible).toBe(exit !== 'death');
  expect(camera.position.distanceTo(p.pos)).toBeGreaterThanOrEqual(follow.length() - 0.01);
});

it('leads a turn before firing and keeps a shot on the rendered ray under impact', () => {
  const { p, ctx } = pilot();
  ctx.input.consumeMouse = () => ({ dx: 16, dy: -8 });
  ctx.input.btn = () => true;
  ctx.fx.shakeEuler.set(0.05, -0.04, 0.01);
  const impact = new THREE.Vector3();
  ctx.proj.spawnBullet = vi.fn(({ pos, dir }: { pos: THREE.Vector3; dir: THREE.Vector3 }) => {
    impact.copy(pos).addScaledVector(dir, pos.distanceTo(p.aimPoint));
    return true;
  });
  p.update(1 / 60, 0);
  const lead = new THREE.Vector3(0, 0, -1).applyQuaternion(p.camQuat)
    .applyQuaternion(p.ship.quaternion.clone().invert());
  expect(lead.x).toBeGreaterThan(0);
  expect(lead.y).toBeGreaterThan(0);
  p.updateCamera(1 / 60);
  impact.project(ctx.camera);
  expect(impact.x).toBeCloseTo(0, 6);
  expect(impact.y).toBeCloseTo(0, 6);
});

it('respects reduced motion while boosting, steering and rolling', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const { p, ctx } = pilot();
  ctx.input.down = () => true;
  ctx.input.consumeMouse = () => ({ dx: 40, dy: 14 });
  ctx.fx.shakeEuler.set(0.05, -0.04, 0.01);
  p.update(1 / 60, 0);
  p.updateCamera(1 / 60);
  expect(ctx.camera.quaternion.angleTo(p.ship.quaternion)).toBeCloseTo(0, 6);
  expect(ctx.camera.fov).toBe(72);
});

it('reuses one cockpit and leaves the aiming area clear after a paused resize', () => {
  const { p, ctx } = pilot();
  const { scene, camera } = ctx;
  p.ship.rotation.set(0.3, -0.7, 1.2);
  // Three separate V presses enter, leave and re-enter the cockpit.
  for (let i = 0; i < 3; i++) {
    p.update(1 / 60, i / 60);
    p.updateCamera(1 / 60);
  }
  const frames = scene.children.filter(child => child instanceof THREE.InstancedMesh);
  expect(frames).toHaveLength(1);
  const [frame] = frames;
  const ray = new THREE.Raycaster();
  for (const aspect of [16 / 9, 9 / 16]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    scene.updateMatrixWorld();
    frame.onBeforeRender({} as THREE.WebGLRenderer, scene, camera, frame.geometry, frame.material as THREE.Material, new THREE.Group());
    for (const x of [-0.35, 0, 0.35]) {
      ray.setFromCamera(new THREE.Vector2(x, 0), camera);
      expect(ray.intersectObject(frame)).toHaveLength(0);
    }
    ray.setFromCamera(new THREE.Vector2(0, -0.85), camera);
    expect(ray.intersectObject(frame)[0].distance).toBeGreaterThan(camera.near);
  }
});
