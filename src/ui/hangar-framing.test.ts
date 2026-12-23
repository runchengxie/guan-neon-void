import * as THREE from 'three';
import { expect, it } from 'vitest';
import { PLAYER_VARIANTS } from '../models/ships.js';
import { frameHangarShip } from './hangar-framing.js';

it.each(PLAYER_VARIANTS)('keeps $id centered at every preview angle after resizing', variant => {
  const { fill, edge } = variant.build();
  const model = new THREE.Group();
  const hull = new THREE.Mesh(fill, new THREE.MeshBasicMaterial());
  model.add(hull);
  const pivot = new THREE.Group();
  pivot.add(model);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(4, 3.5, -5);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const center = new THREE.Box3().setFromObject(hull).getCenter(new THREE.Vector3());
  const point = new THREE.Vector3();
  const positions = fill.getAttribute('position');

  for (const aspect of [474 / 570, 335 / 166, 1]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    frameHangarShip(pivot, model, camera);
    let peak = 0;
    for (let step = 0; step < 48; step++) {
      pivot.rotation.y = step * Math.PI / 24;
      pivot.updateMatrixWorld();
      expect(point.copy(center).applyMatrix4(model.matrixWorld).length()).toBeLessThan(1e-6);
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(hull.matrixWorld).project(camera);
        peak = Math.max(peak, Math.abs(point.x), Math.abs(point.y));
      }
    }
    expect(peak).toBeLessThan(0.96);
    expect(peak).toBeGreaterThan(0.8);
  }
  hull.material.dispose();
  fill.dispose();
  edge.dispose();
});
