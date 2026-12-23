import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createChapterScenery } from './chapter-scenery.js';

describe('chapter scenery', () => {
  it('uses one closed, irregular rock mesh across the first reef', () => {
    const stone = new THREE.Texture();
    const group = createChapterScenery(0, stone);
    expect(group.children).toHaveLength(1);
    const mesh = group.children[0] as THREE.InstancedMesh;
    expect((mesh.material as THREE.MeshBasicMaterial).map).toBe(stone);
    const positions = mesh.geometry.getAttribute('position');
    const v = new THREE.Vector3();
    const edges = new Set<string>();
    const radii = [];
    for (let i = 0; i < positions.count; i++) {
      const a = v.fromBufferAttribute(positions, i).toArray().join();
      radii.push(v.length());
      const b = v.fromBufferAttribute(positions, i % 3 === 2 ? i - 2 : i + 1).toArray().join();
      if (!edges.delete(`${b}>${a}`)) edges.add(`${a}>${b}`);
    }
    expect(edges.size).toBe(0);
    expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(0.2);
  });

  it.each([0, 1, 2, 3, 4, 5])('keeps chapter %i visible outside the flight envelope', (chapter) => {
    const stone = new THREE.Texture();
    const plates = new THREE.Texture();
    const group = createChapterScenery(chapter, stone, plates);
    const transform = new THREE.Matrix4();
    const center = new THREE.Vector3();
    const vertex = new THREE.Vector3();
    const camera = new THREE.PerspectiveCamera(72, 9 / 16, 0.1, 9000);
    let nearestPlane = Infinity;
    let visiblePieces = 0;
    let triangles = 0;
    expect(group.children.length).toBeLessThanOrEqual(3);
    expect(group.children.length).toBeLessThanOrEqual([1, 2, 3, 2, 2, 2][chapter]);
    const material = (group.children[0] as THREE.InstancedMesh).material;
    expect((material as THREE.MeshBasicMaterial).map).toBe(chapter < 3 ? stone : plates);
    for (const mesh of group.children as THREE.InstancedMesh[]) {
      expect(mesh.material).toBe(material);
      expect(mesh.instanceColor?.count).toBe(mesh.count);
      const geometry = mesh.geometry;
      const normals = geometry.getAttribute('normal');
      for (let i = 0; i < normals.count; i++) {
        expect(vertex.fromBufferAttribute(normals, i).length()).toBeCloseTo(1, 4);
      }
      const positions = geometry.getAttribute('position');
      triangles += mesh.count * (geometry.index?.count ?? positions.count) / 3;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, transform);
        center.setFromMatrixPosition(transform).normalize();
        let visible = false;
        for (let j = 0; j < positions.count; j++) {
          vertex.fromBufferAttribute(positions, j).applyMatrix4(transform);
          // Every vertex lies outside a common tangent plane for the whole
          // instance, so the faces cannot cut through the arena either.
          nearestPlane = Math.min(nearestPlane, center.dot(vertex));
          if (vertex.z >= 0) continue;
          vertex.project(camera);
          if (Math.abs(vertex.x) < 0.94 && Math.abs(vertex.y) < 0.94) visible = true;
        }
        if (visible) visiblePieces++;
      }
    }
    expect(nearestPlane).toBeGreaterThan(1200 * 1.15 + 30);
    expect(visiblePieces).toBeGreaterThan(3);
    expect(triangles).toBeLessThan(18000);
  });
});
