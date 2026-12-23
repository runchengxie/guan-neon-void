import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { createServer } from 'vite';
import { isolateTestPointer } from './pointer-isolation.mjs';

// One camera per chapter. Angles are in degrees, positions in game units.
// [yaw, elevation, vertical FOV, roll, x, y, z, ultra]
const views = [
  [-43, 7, 30, 5, 840, 100, 210],
  [25, -9, 26, -10, 0, 0, 0],
  [21, 0, 36, 7, 0, 130, 0],
  [-14, -7, 39, 11, -750, -240, -340, true],
  [-11, -12, 33, 18, -550, -120, 200],
  [-3, 14, 43, 9, 0, 0, -260, true],
];

// Only the temporary Vite server exposes this camera. No capture code in the game.
const cameraPlugin = {
  name: 'chapter-camera',
  enforce: 'pre',
  transform(source, id) {
    if (!id.endsWith('/src/main.ts')) return;
    return source + `
renderer.setAnimationLoop(null);
THREE.DefaultLoadingManager.onLoad = () => { window.texturesReady = true; };
window.drawChapter = ([chapter, yaw, elevation, fov, roll, x, y, z, ultra]) => {
  const rad = Math.PI / 180;
  ctx.game.state = chapter === 0 || chapter === 5 ? 'menu' : 'playing';
  ctx.player.ship.visible = false;
  ctx.enemies.wave = chapter * 5 + 1;
  camera.position.set(x, y, z);
  camera.fov = fov;
  camera.rotation.set(elevation * rad, -yaw * rad, roll * rad, 'YXZ');
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  renderPipeline.setQuality(ultra ? 'ultra' : 'high');
  ctx.env.update(0, 2);
  ctx.env.boundary.visible = false;
  ctx.env.asteroids.forEach(a => { a.group.visible = false; });
  ctx.env.dust.visible = false;
  renderPipeline.render();
  return renderer.domElement.toDataURL('image/png');
};
`;
  },
};

async function capture(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1360, height: 450 } });
  await isolateTestPointer(page.context());
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.addInitScript(() => {
    let seed = 1234567;
    Math.random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', res => { if (res.status() >= 400) errors.push(res.url()); });
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto(`${url}?e2e`);
  await page.waitForFunction(() => window.texturesReady && window.drawChapter);
  const images = [];
  for (const [index, view] of views.entries()) {
    const frame = await page.evaluate(args => window.drawChapter(args), [index, ...view]);
    const bytes = Buffer.from(frame.split(',')[1], 'base64');
    const image = await sharp(bytes).resize(680, 225).webp({ quality: 91, effort: 6, smartSubsample: true }).toBuffer();
    const stats = await sharp(image).stats();
    assert.ok(stats.channels[0].stdev > 4, `Blank chapter ${index + 1}`);
    images.push(image);
  }
  assert.deepEqual(errors, []);
  const total = images.reduce((bytes, file) => bytes + file.length, 0);
  assert.ok(total <= 250000, 'Chapter art exceeds 250 kB');
  return images;
}

const directory = process.argv[2];
if (!directory) throw new Error('Usage: npm run render:chapters -- <new-directory>');
const server = await createServer({
  configFile: 'configs/vite.config.js',
  mode: 'github-pages',
  server: { host: '127.0.0.1', port: 4269, strictPort: true },
  plugins: [cameraPlugin],
});
let browser;
try {
  await server.listen();
  const args = process.env.NEON_VOID_TEST_GPU === '1' ? ['--enable-gpu'] : ['--use-angle=swiftshader'];
  browser = await chromium.launch({ args });
  const images = await capture(browser, server.resolvedUrls.local[0]);
  await mkdir(directory);
  for (const [i, image] of images.entries()) {
    const path = join(directory, `ch${i + 1}.webp`);
    await writeFile(path, image, { flag: 'wx' });
    console.log(path, image.length);
  }
} finally {
  try { await browser?.close(); } finally { await server.close(); }
}
