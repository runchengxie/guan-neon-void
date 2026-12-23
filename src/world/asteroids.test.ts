import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { Environment } from './environment.js';

it('uses one opaque surface per hazard and keeps its collision and respawn geometry', () => {
  const scene = new THREE.Scene();
  const stone = new THREE.Texture();
  const env: Environment = Object.assign(Object.create(Environment.prototype), {
    stone,
    ctx: { player: { pos: new THREE.Vector3() } },
  });
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
  try {
    env.buildAsteroids(scene);
    expect(env.asteroids).toHaveLength(26);
    const geometries = new Set<THREE.BufferGeometry>();
    for (const a of env.asteroids) {
      expect(a.group.children).toHaveLength(1);
      const mesh = a.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      expect(mesh.isMesh).toBe(true);
      expect(mesh.material.transparent).toBe(false);
      expect(mesh.material.map).toBe(stone);
      expect(mesh.material.vertexColors).toBe(true);
      expect(a.radius).toBeCloseTo(a.group.scale.x * 1.15);
      expect(a.hp).toBeCloseTo(a.group.scale.x * 2.4);
      geometries.add(mesh.geometry);
      a.group.visible = a.active = false;
      env.spawnAsteroid(a);
      expect(a.group.visible && a.active).toBe(true);
      expect(a.group.children[0]).toBe(mesh);
    }
    expect(geometries.size).toBe(4);
    for (const geometry of geometries) {
      const p = geometry.getAttribute('position');
      expect(geometry.getAttribute('color').count).toBe(p.count);
      expect(p.count / 3).toBeLessThanOrEqual(180);
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        expect(v.fromBufferAttribute(p, i).length()).toBeCloseTo(1.03);
        expect(v.fromBufferAttribute(geometry.getAttribute('normal'), i).length()).toBeCloseTo(1);
      }
    }
    random.mockReturnValue(0.999999);
    env.buildAsteroids(new THREE.Scene());
    const v = new THREE.Vector3();
    for (const a of env.asteroids.slice(0, 4)) {
      const geo = (a.group.children[0] as THREE.Mesh).geometry;
      const p = geo.getAttribute('position');
      let extent = 0;
      for (let i = 0; i < p.count; i++) extent = Math.max(extent, v.fromBufferAttribute(p, i).length());
      expect(extent * a.group.scale.x).toBeLessThanOrEqual(a.radius + 0.00001);
    }
  } finally {
    random.mockRestore();
  }
});
