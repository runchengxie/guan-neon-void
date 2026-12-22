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
