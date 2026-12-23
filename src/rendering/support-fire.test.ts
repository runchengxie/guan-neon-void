import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { RuntimeContext } from '../types/runtime.js';
import { buildPort } from '../ui/departure.js';
import { SupportFire } from './support-fire.js';

function setup() {
  const scene = new THREE.Scene();
  const battery = new SupportFire(scene);
  const mesh = scene.children[0] as THREE.Mesh<THREE.InstancedBufferGeometry>;
  const fx = { flash: vi.fn(), sparks: vi.fn() };
  return { battery, mesh, fx, scene };
}

describe('carrier support fire', () => {
  it('keeps the same moving launch point with scenery on or off', () => {
    const scene = new THREE.Scene();
    const port = buildPort(scene);
    const ctx = { player: { dead: false }, game: { state: 'playing' }, enemies: { state: 'active' } } as unknown as RuntimeContext;
    port.reset();
    const initial = port.supportOrigin.clone();
    expect(initial.length()).toBeGreaterThan(1500);
    port.update(ctx, 4, false);
    expect(scene.children[0].visible).toBe(false);
    const hidden = port.supportOrigin.clone();
    expect(hidden.distanceTo(initial)).toBeGreaterThan(10);
    port.reset();
    expect(port.supportOrigin).toEqual(initial);
    port.update(ctx, 4, true);
    expect(scene.children[0].visible).toBe(true);
    expect(port.supportOrigin).toEqual(hidden);
  });

  it('snapshots pooled targets and limits guided traces to the launch rail', () => {
    const { battery, mesh, fx } = setup();
    const origin = new THREE.Vector3(0, 0, -2000);
    const target = new THREE.Vector3(0, 0, -300);
    battery.fire('laser', origin, target, fx);
    battery.fire('missile', origin, target, fx);
    origin.setScalar(0);
    target.setScalar(0);
    battery.update(0);
    expect(mesh.geometry.getAttribute('muzzle').getZ(0)).toBe(-2000);
    expect(mesh.geometry.getAttribute('impact').getZ(0)).toBe(-300);
    expect(mesh.geometry.getAttribute('impact').getZ(1)).toBeLessThan(-1900);
    expect(fx.sparks).toHaveBeenCalledTimes(1);
    battery.reset();
    battery.update(0);
    expect(mesh.visible).toBe(false);
  });

  it('draws a spread and overlapping fire in one bounded batch, then clears it', () => {
    const { battery, mesh, fx, scene } = setup();
    const origin = new THREE.Vector3(400, 900, -2000);
    const target = new THREE.Vector3(0, 0, -400);
    battery.fire('barrage', origin, target, fx);
    battery.update(0);
    expect(mesh.geometry.instanceCount).toBeGreaterThan(1);
    for (let i = 0; i < 48; i++) battery.fire(i % 2 ? 'gun' : 'intercept', origin, target, fx);
    battery.update(0.5);
    expect(scene.children).toHaveLength(1);
    expect(mesh.geometry.instanceCount).toBe(mesh.geometry.getAttribute('tint').count);
    battery.update(0);
    expect(mesh.visible).toBe(false);
  });
});
