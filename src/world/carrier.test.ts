import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createCarrier } from './carrier.js';

describe('carrier backdrop', () => {
  it('fits the flyby camera and keeps the hull and exhaust batched', () => {
    const carrier = createCarrier();
    const size = new THREE.Box3().setFromObject(carrier).getSize(new THREE.Vector3());
    expect(Math.abs(size.x - 1000)).toBeLessThan(100);
    expect(Math.abs(size.y - 135)).toBeLessThan(25);
    expect(Math.abs(size.z - 260)).toBeLessThan(20);
    let batches = 0;
    let triangles = 0;
    carrier.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return;
      expect(child.material).toMatchObject({ fog: false, vertexColors: true, map: null });
      const { position, color, normal } = child.geometry.attributes;
      expect(position.count).toBe(color.count);
      expect(color.array.every(Number.isFinite)).toBe(true);
      if (!child.material.transparent) {
        const n = new THREE.Vector3();
        for (let i = 0; i < position.count; i++) {
          if (!(Math.abs(n.fromBufferAttribute(normal, i).lengthSq() - 1) <= 1e-5)) {
            throw new Error(`Invalid hull normal at vertex ${i}`);
          }
        }
      }
      batches++;
      triangles += (child.geometry.index ?? position).count / 3;
    });
    expect(batches).toBeGreaterThan(0);
    expect(batches).toBeLessThanOrEqual(3);
    expect(triangles).toBeLessThanOrEqual(10_000);
  });

  it('bakes the local sun direction without moving panels or mutating the input', () => {
    const sun = new THREE.Vector3(-2900, -1100, -2100);
    const original = sun.clone();
    function hull(group: THREE.Group) {
      const body = group.children.find(child => child instanceof THREE.Mesh && !child.material.transparent);
      if (!(body instanceof THREE.Mesh)) throw new Error('Missing opaque carrier hull');
      return body.geometry.attributes;
    }
    const front = hull(createCarrier());
    const back = hull(createCarrier(sun));
    expect(sun).toEqual(original);
    expect(front.position.array.every((v: number, i: number) => v === back.position.array[i])).toBe(true);
    expect(front.color.array.some((v: number, i: number) => v !== back.color.array[i])).toBe(true);
  });
});
