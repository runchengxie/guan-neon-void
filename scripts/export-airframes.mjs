import { lstat, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LineSegments, Mesh, MeshStandardMaterial, Scene } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildAirframe } from '../src/models/airframes.ts';

// Three's texture-free GLB path only needs asynchronous Blob reads in Node.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

async function encode(id) {
  const scene = new Scene();
  const { fill, edge } = buildAirframe(id, 'paint');
  const hull = new Mesh(fill, new MeshStandardMaterial({ vertexColors: true, metalness: 0.38, roughness: 0.37 }));
  const outline = new LineSegments(edge, new MeshStandardMaterial({ color: 0x384868 }));
  hull.name = `${id}_Hull`;
  outline.name = `${id}_Outline`;
  scene.add(hull, outline);
  return new Uint8Array(await new GLTFExporter().parseAsync(scene, { binary: true }));
}

async function exportAirframes(dir) {
  if (process.argv.length !== 3 || !dir?.trim()) {
    throw new Error('Usage: npm run export:airframes -- <output-dir>');
  }
  const files = ['interceptor', 'striker', 'phantom'].map(id => ({ id, path: join(dir, `${id}.glb`) }));
  await mkdir(dir, { recursive: true });
  // Preflight the full set including dangling symlinks. Exclusive writes also guard against races.
  for (const { path } of files) {
    try {
      await lstat(path);
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    throw new Error(`Refusing to overwrite ${path}`);
  }
  const buffers = await Promise.all(files.map(({ id }) => encode(id)));
  for (const [i, { path }] of files.entries()) {
    await writeFile(path, buffers[i], { flag: 'wx' });
    console.log(path);
  }
}

exportAirframes(process.argv[2]).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
