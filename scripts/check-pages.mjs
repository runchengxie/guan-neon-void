import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { isolateTestPointer } from './pointer-isolation.mjs';

const base = '/guan-neon-void/';
const server = await preview({
  configFile: 'configs/vite.config.js',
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
    page.on('console', message => {
      if (message.type() === 'error' && message.text().includes('THREE.WebGLProgram')) errors.push(message.text());
    });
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
    await page.locator('#btn-fleet').click();
    await page.locator('#fleet-continue').click();
    await page.locator('#fleet-pause').click();
    await page.locator('#fleet-exit').click();
    console.log('Offline carrier module loaded.');
    // Match the full offline set, including combat and ending portraits that
    // are loaded on demand much later in the campaign.
    const portraits = await page.evaluate(async () => {
      const stores = await Promise.all((await caches.keys()).map(key => caches.open(key)));
      const requests = (await Promise.all(stores.map(store => store.keys()))).flat();
      return requests.map(r => new URL(r.url).pathname).filter(path => path.includes('/avatars/')).sort();
    });
    const current = readdirSync('public/avatars')
      .filter(name => name === 'crew-table.webp'
        || /^(companion-preset|navigator|linye|leijun|shuang|nova|horse|rabbit|parrot|scorpion|weaver)-.+\.webp$/.test(name))
      .map(name => `${base}avatars/${name}`).sort();
    assert.deepEqual(portraits, current);
    for (const name of ['nova-smile', 'horse-serious', 'horse-battle']) {
      const url = `${base}avatars/${name}.webp`;
      assert.ok(portraits.includes(url), url);
      await page.evaluate(async src => {
        const img = new Image();
        img.src = src;
        await img.decode();
      }, url);
    }
    console.log('Offline portraits verified:', portraits.length);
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
    const radio = page.locator('#comm-avatar.has-img');
    await radio.waitFor({ state: 'visible' });
    const path = await radio.evaluate(async el => {
      const img = new Image();
      img.src = el.style.backgroundImage.split('"')[1];
      await img.decode();
      return new URL(img.src).pathname;
    });
    assert.equal(path, `${base}avatars/navigator-serious.webp`);
    assert.deepEqual(errors, []);
    console.log('Offline Story loaded with portrait:', path);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
