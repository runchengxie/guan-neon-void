import { expect, test } from './fixtures.js';

const snapshot = page => page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot());

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.fulfill({ status: 200, body: '' }));
  await page.addInitScript(() => {
    localStorage.setItem('neonvoid.prologueSeen', '1');
    localStorage.setItem('neonvoid.prologueSeen.presets', '1');
  });
  await page.goto('/?e2e');
});

test('Solo shows a visible bank and explains why F cannot switch roles', async ({ page }) => {
  await page.locator('#btn-start').click();
  await expect.poll(() => snapshot(page)).toMatchObject({ state: 'playing', locked: true });
  // Let the first locked frame compile before timing the keyboard response.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.down('KeyD');
  await expect.poll(async () => (await snapshot(page)).modelBank).toBeLessThan(-0.2);
  await page.keyboard.up('KeyD');
  await page.keyboard.press('KeyF');
  await expect(page.locator('#toasts .toast').filter({ hasText: /单飞|Solo/ })).toBeVisible();
  expect(await snapshot(page)).toMatchObject({ aiPickerOpen: false, aiPickerTimeScale: 1 });
});

test('a physical keyboard can open and close the picker in touch mode', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 320 });
  await page.locator('#mode-sel [data-mode=touch]').click();
  await page.locator('#btn-start-story').click();
  await page.keyboard.down('KeyF');
  const menu = page.locator('#desk-ai-menu');
  await expect(menu).toBeInViewport({ ratio: 0.99 });
  await expect(menu.locator('.desk-ai-option:visible')).toHaveCount(3);
  expect(await snapshot(page)).toMatchObject({ controlMode: 'touch', aiPickerTimeScale: 0.4 });
  await page.keyboard.press('Digit2');
  await page.keyboard.up('KeyF');
  await expect(menu).toBeHidden();
  expect(await snapshot(page)).toMatchObject({ companionMode: 'repair', aiPickerTimeScale: 1, weapon: 'pulse' });
});
