import { expect, test } from '@playwright/test';

test('a previous Story visit reaches the first radio call with the current preset', async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.fulfill({ status: 200, body: '' }));
  await page.addInitScript(() => {
    localStorage.setItem('neonvoid.lilyBayVisited', '1');
    localStorage.setItem('neonvoid.settings', JSON.stringify({ companionMode: 'salvage' }));
  });
  await page.goto('/?e2e');
  await page.locator('#btn-start-story').click();
  await expect(page.locator('#comm-name')).toContainText('星雨');
  await expect(page.locator('#comm-text')).toContainText('靠窗');
  await expect(page.locator('#comm-avatar')).toHaveCSS('background-image', /salvage-smile/);
  expect(await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot().enemyWave)).toBe(1);
});
