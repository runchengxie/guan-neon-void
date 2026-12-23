import * as THREE from 'three';
import { expect, it } from 'vitest';
import { createPlanetSurface } from './planet.js';

it('changes the sky without rebuilding meshes and keeps the ring light in sync', () => {
  const planet = new THREE.Group();
  const surface = createPlanetSurface(10, new THREE.Texture());
  const { body, rings } = surface;
  const colors = new Set<number>();
  const sun = new THREE.Vector3(2, 0, 0);
  for (let chapter = 0; chapter < 6; chapter++) {
    surface.setChapter(chapter, planet, sun);
    colors.add(body.material.uniforms.cloud.value.getHex());
    expect(body.material.uniforms.lightDir.value.toArray()).toEqual([1, 0, 0]);
    expect(rings.material.uniforms.lightDir).toBe(body.material.uniforms.lightDir);
    surface.setLight(null);
    expect(body.material.uniforms.lightDir.value.length()).toBeCloseTo(1);
    expect(body.material.uniforms.lightDir.value.y).not.toBe(0);
  }
  expect(colors.size).toBe(6);
  expect(surface.body).toBe(body);
  expect(surface.rings).toBe(rings);
  expect(sun.x).toBe(2);
});
