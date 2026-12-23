import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { isolateTestPointer } from './pointer-isolation.mjs';

const base = '/guan-neon-void/';
const [width = 1280, height = 720] = process.argv.slice(2).map(Number);
assert.ok(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0,
  'Usage: node scripts/benchmark-render.mjs [width height]');

async function runScene(browser, quality, theme) {
  const page = await browser.newPage({ viewport: { width, height } });
  await isolateTestPointer(page.context());
  try {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', entry => {
      if (entry.type() === 'error') errors.push(entry.text());
    });
    await page.addInitScript(settings => {
      localStorage.setItem('neonvoid.settings', JSON.stringify(settings));
      let seed = 101;
      Math.random = () => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
    }, { quality, theme });
    await page.goto(`http://127.0.0.1:4197${base}?autotest&e2e&metrics&wave=16`);
    await page.waitForFunction(() => window.__NEON_VOID_TEST__?.snapshot().wave === 16);
    const result = await page.evaluate(async () => {
      const canvas = document.querySelector('canvas.game');
      const gl = canvas.getContext('webgl2');
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
      const snapshot = () => window.__NEON_VOID_TEST__.snapshot();
      const initialRatio = snapshot().renderPixelRatio;
      const start = performance.now();
      let last = start;
      let frames = 0;
      const tail = [];
      while (last - start < 10000) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        const now = performance.now();
        if (last - start >= 5000) tail.push(now - last);
        last = now;
        frames++;
      }
      const end = snapshot();
      const steadyMs = tail.reduce((sum, dt) => sum + dt, 0);
      tail.sort((a, b) => a - b);
      return {
        gpu, initialRatio, finalRatio: end.renderPixelRatio,
        buffer: [canvas.width, canvas.height],
        fps: Math.round(frames * 1000 / (last - start)),
        lastFiveSecondsFps: steadyMs ? Math.round(tail.length * 1000 / steadyMs) : null,
        lastFiveSecondsP95Ms: Math.round(tail[Math.ceil(tail.length * 0.95) - 1]),
        state: end.state, poolMisses: end.metrics.poolMisses,
      };
    });
    assert.deepEqual(errors, []);
    assert.equal(result.state, 'playing', 'Combat ended before the sample finished');
    assert.deepEqual(result.poolMisses, {});
    console.log(JSON.stringify({ quality, theme, viewport: [width, height], ...result }));
  } finally {
    await page.close();
  }
}

const server = await preview({
  configFile: 'configs/vite.config.js',
  base, mode: 'github-pages',
  preview: { host: '127.0.0.1', port: 4197, strictPort: true },
});
try {
  const args = ['--enable-gpu'];
  if (process.platform === 'win32') args.push('--use-angle=d3d11');
  const browser = await chromium.launch({ args });
  try {
    for (const theme of ['dark', 'light']) {
      for (const quality of ['high', 'ultra']) await runScene(browser, quality, theme);
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
