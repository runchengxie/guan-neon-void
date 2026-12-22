import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createChapterScenery } from './chapter-scenery.js';

describe('chapter scenery', () => {
  it.each([0, 1, 2, 3, 4, 5])('keeps chapter %i visible outside the flight envelope', (chapter) => {
    const group = createChapterScenery(chapter);
    const transform = new THREE.Matrix4();
    const center = new THREE.Vector3();
    const vertex = new THREE.Vector3();
    const camera = new THREE.PerspectiveCamera(72, 9 / 16, 0.1, 9000);
    let nearestPlane = Infinity;
    let visiblePieces = 0;
    let triangles = 0;
    expect(group.children.length).toBeLessThanOrEqual(3);
    for (const mesh of group.children as THREE.InstancedMesh[]) {
      const geometry = mesh.geometry;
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
