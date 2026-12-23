import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Color } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { buildAirframe } from '../src/models/airframes.ts';

function outputDir(onTestFinished) {
  const dir = mkdtempSync(join(tmpdir(), 'neon-glb-'));
  onTestFinished(() => rmSync(dir, { recursive: true }));
  return dir;
}

function run(dir) {
  execFileSync(process.execPath, ['--experimental-strip-types', 'scripts/export-airframes.mjs', dir], { stdio: 'pipe' });
}

it('round-trips the original hulls and outline segments without preview lighting', async ({ onTestFinished }) => {
  const dir = outputDir(onTestFinished);
  run(dir);
  for (const id of ['interceptor', 'striker', 'phantom']) {
    const bytes = readFileSync(join(dir, `${id}.glb`));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
    const hull = scene.getObjectByName(`${id}_Hull`);
    const outline = scene.getObjectByName(`${id}_Outline`);
    const { fill, edge } = buildAirframe(id);
    expect(hull.isMesh).toBe(true);
    expect(hull.material.metalness).toBeCloseTo(0.38);
    expect(hull.material.roughness).toBeCloseTo(0.37);
    expect(outline.isLineSegments).toBe(true);
    expect(hull.geometry.attributes.position.array).toEqual(fill.attributes.position.array);
    expect(outline.geometry.attributes.position.array).toEqual(edge.attributes.position.array);
    const rgb = hull.geometry.attributes.color.array;
    const paint = new Color(id === 'phantom' ? 0x384868 : 0x93b7d5);
    expect(rgb.slice(0, 3)).toEqual(Float32Array.from(paint.toArray()));
    expect(rgb.every(x => x >= 0 && x <= 1)).toBe(true);
  }
});

it('leaves every file untouched if even the last target exists', ({ onTestFinished }) => {
  const dir = outputDir(onTestFinished);
  const existing = join(dir, 'phantom.glb');
  writeFileSync(existing, 'edited');
  expect(() => run(dir)).toThrow(/phantom\.glb/);
  expect(readFileSync(existing, 'utf8')).toBe('edited');
  expect(readdirSync(dir)).toEqual(['phantom.glb']);
});
