import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { isolateTestPointer } from './pointer-isolation.mjs';

const base = '/guan-neon-void/';
const server = await preview({
  base,
  mode: 'github-pages',
  preview: { host: '127.0.0.1', port: 4195, strictPort: true },
});
try {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 667, height: 300 } });
    await isolateTestPointer(page.context());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (response.status() >= 400) errors.push(response.url());
    });
    await page.goto(`http://127.0.0.1:4195${base}`, { waitUntil: 'domcontentloaded' });
    await page.locator('#btn-start-story').waitFor();
    for (const id of ['btn-wishpool', 'btn-leaderboard', 'go-upload-box', 'vo-upload-box']) {
      assert.equal(await page.locator(`#${id}`).evaluate(el => el.style.display), 'none');
    }
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.context().setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    const storyTitle = page.locator('#btn-start-story strong');
    await storyTitle.waitFor();
    assert.equal(await storyTitle.textContent(), 'Story');
    for (const [lang, title] of [['zh-CN', '剧情模式'], ['en-US', 'Story']]) {
      await Promise.all([
        page.waitForEvent('domcontentloaded'),
        page.locator('#btn-language').click(),
      ]);
      await storyTitle.waitFor();
      assert.equal(await page.locator('html').getAttribute('lang'), lang);
      assert.equal(await storyTitle.textContent(), title);
    }
    console.log('Both language catalogs work offline.');
    await page.locator('#btn-chapter-select').click();
    const images = await page.locator('.chapter-photo').evaluateAll(nodes => Promise.all(
      nodes.map(async img => { await img.decode(); return new URL(img.src).pathname; }),
    ));
    assert.deepEqual(images, Array.from({ length: 6 }, (_, i) => `${base}chapters/ch${i + 1}.webp`));
    await page.locator('#btn-chapter-back').click();
    console.log('Offline chapter photos loaded:', images.length);
    await page.locator('#btn-call-crew img').evaluate(img => img.decode());
    await page.locator('#btn-call-crew').click();
    await page.locator('[data-contact="navigator"]').click();
    await page.locator('[data-mood="smile"]').click();
    const crewPath = await page.locator('#crew-portrait').evaluate(async img => {
      await img.decode();
      return new URL(img.src).pathname;
    });
    assert.equal(crewPath, `${base}avatars/navigator-smile.webp`);
    await page.locator('#btn-hangar-back').click();
    console.log('Offline crew call loaded with portrait:', crewPath);
    await page.locator('#btn-start-story').click();
    await page.waitForFunction(() => Array.from(document.querySelectorAll('[style]'))
      .some(el => el.style.backgroundImage.includes('avatars/')));
    const path = await page.evaluate(async () => {
      const el = Array.from(document.querySelectorAll('[style]'))
        .find(node => node.style.backgroundImage.includes('avatars/'));
      const img = new Image();
      img.src = el.style.backgroundImage.split('"')[1];
      await img.decode();
      return new URL(img.src).pathname;
    });
    assert.ok(path.startsWith(`${base}avatars/`), path);
    assert.deepEqual(errors, []);
    console.log('Offline Story loaded with portrait:', path);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
