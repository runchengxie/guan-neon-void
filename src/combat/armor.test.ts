import * as THREE from 'three';
import { expect, it } from 'vitest';
import { getAssets } from '../models/ships.js';

it('keeps warning lights live on opaque armor while fading hull lines', () => {
  const { fill, line } = getAssets('kamikaze').mats;
  const basic = THREE.ShaderLib.basic;
  const shader = {
    vertexShader: basic.vertexShader,
    fragmentShader: basic.fragmentShader,
    uniforms: {},
  } as Parameters<typeof fill.onBeforeCompile>[0];
  fill.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  expect(fill.transparent).toBe(false);
  expect(line.transparent).toBe(true);
  expect(line.depthWrite).toBe(false);
  expect(line.opacity).toBeLessThan(0.2);
  expect(shader.uniforms.signalColor.value).toBe(line.color);
  expect(shader.uniforms.signalColor.value).not.toBe(getAssets('scout').mats.line.color);
  expect(shader.vertexShader).toContain('vAlloy =');
  expect(shader.fragmentShader).toContain('signalColor *');
});

it('shares a shader program across armor without shading ordinary meshes', () => {
  const armor = getAssets('kamikaze').mats.fill;
  expect(armor.customProgramCacheKey()).toBe(getAssets('scout').mats.fill.customProgramCacheKey());
  expect(armor.customProgramCacheKey()).not.toBe(new THREE.MeshBasicMaterial().customProgramCacheKey());
});
