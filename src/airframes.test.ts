import * as THREE from 'three';
import { expect, it } from 'vitest';
import { PLAYER_VARIANTS } from './ships.js';

it.each(PLAYER_VARIANTS)('builds $id as a closed, symmetric hull with a single outline batch', variant => {
  const { fill, edge } = variant.build();
  const positions = fill.getAttribute('position');
  const normal = fill.getAttribute('normal');
  const color = fill.getAttribute('color');
  const lines = edge.getAttribute('position');
  expect(fill.groups).toHaveLength(0);
  expect(edge.groups).toHaveLength(0);
  expect(positions.count % 3).toBe(0);
  expect(lines.count % 2).toBe(0);
  expect(lines.count).toBeGreaterThan(0);
  expect(color.count).toBe(positions.count);
  expect(color.array.every(Number.isFinite)).toBe(true);
  const point = new THREE.Vector3();
  const vertices = new Set<string>();
  const unmatched = new Set<string>();
  for (let i = 0; i < positions.count; i++) {
    const a = point.fromBufferAttribute(positions, i).toArray().join();
    const next = i % 3 === 2 ? i - 2 : i + 1;
    const b = point.fromBufferAttribute(positions, next).toArray().join();
    vertices.add(a);
    // Each triangle edge must have a neighbor with the opposite winding.
    if (!unmatched.delete(`${b}>${a}`)) unmatched.add(`${a}>${b}`);
    expect(point.fromBufferAttribute(normal, i).length()).toBeCloseTo(1);
  }
  expect(unmatched.size).toBe(0);
  for (let i = 0; i < lines.count; i++) {
    point.fromBufferAttribute(lines, i);
    expect(vertices.has(point.toArray().join())).toBe(true);
    point.x *= -1;
    expect(vertices.has(point.toArray().join())).toBe(true);
  }
  edge.dispose();
  fill.dispose();
});

// Sample the opaque projected hull from the normal flight camera. Ignore
// paint and exhaust so cosmetic differences cannot pass for a new silhouette.
function tailView(variant: (typeof PLAYER_VARIANTS)[number]) {
  const { fill, edge, engines } = variant.build();
  const ship = new THREE.Mesh(fill, new THREE.MeshBasicMaterial());
  const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.1, 9000);
  camera.position.set(0, 2.6, 10.2);
  camera.updateMatrixWorld();
  const ray = new THREE.Raycaster();
  const point = new THREE.Vector2();
  const pixels = new Set<number>();
  // Each exhaust sprite should sit just behind a real nozzle.
  for (const engine of engines) {
    ray.set(engine, new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(ship)[0]?.distance).toBeLessThan(0.1);
  }
  // One sample per 6 CSS pixels at 1280 × 720.
  for (let y = 0; y < 42; y++) {
    for (let x = 0; x < 52; x++) {
      ray.setFromCamera(point.set((x + 0.5) * 6 / 640, -(y + 0.5) / 60), camera);
      if (ray.intersectObject(ship).length) pixels.add(y * 52 + x);
    }
  }
  expect(Math.min(...pixels)).toBeGreaterThan(6 * 52);
  ship.material.dispose();
  fill.dispose();
  edge.dispose();
  return pixels;
}

it('distinguishes all three ships from behind while keeping the reticle clear', () => {
  const views = PLAYER_VARIANTS.map(tailView);
  // At least one pair of large structures must read outside the fuselage
  // on each hull: tall fins, underslung pods or a forked outer wing.
  const samples = (id: string) => [...views[PLAYER_VARIANTS.findIndex(variant => variant.id === id)]];
  expect(samples('interceptor').filter(p => p % 52 > 10 && p < 16 * 52).length).toBeGreaterThan(15);
  expect(samples('striker').filter(p => p % 52 > 24 && p >= 29 * 52).length).toBeGreaterThan(15);
  expect(samples('phantom').filter(p => p % 52 > 20 && p < 15 * 52).length).toBeGreaterThan(15);
  for (let i = 1; i < views.length; i++) {
    for (let j = 0; j < i; j++) {
      const common = [...views[i]].filter(pixel => views[j].has(pixel)).length;
      const union = views[i].size + views[j].size - common;
      expect(common / union, `${PLAYER_VARIANTS[i].id} vs ${PLAYER_VARIANTS[j].id}`).toBeLessThan(0.6);
    }
  }
});
