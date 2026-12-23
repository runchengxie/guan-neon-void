import { expect, test } from './fixtures.js';

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.fulfill({ status: 200, body: '' }));
});

test('Story shows a carrier mark and accepts a charged strike', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?e2e');
  await page.locator('#btn-chapter-select').click();
  await page.locator('.chapter-go').nth(1).click();
  await page.evaluate(() => globalThis.__NEON_VOID_TEST__.chargeStrike());
  await expect(page.locator('#support-status')).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('#support-mark')).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('q');
  await page.waitForFunction(() => globalThis.__NEON_VOID_TEST__.snapshot().supportCalls === 1);
  await expect(page.locator('#support-mark')).toBeHidden();
  expect(errors).toEqual([]);
});

test('chapter three opens the escort objective with a marked attacker', async ({ page }) => {
  await page.goto('/?e2e');
  await page.locator('#btn-chapter-select').click();
  await page.locator('.chapter-go').nth(2).click();
  await expect(page.locator('#escort-mark')).toBeVisible({ timeout: 22_000 });
  await expect(page.locator('#escort-mark')).toContainText('3/3');
});

test('carrier loads on demand and offers a reversible graphics choice', async ({ page }) => {
  const modules = [];
  page.on('request', r => { if (r.url().includes('/src/fleet/bridge.ts')) modules.push(r.url()); });
  await page.goto('/?e2e');
  await expect(page.locator('#btn-fleet')).toBeVisible();
  expect(modules).toHaveLength(0);
  await page.locator('#btn-fleet').click();
  await page.locator('#fleet-continue').click();
  expect(modules).toHaveLength(1);
  await page.evaluate(() => globalThis.__NEON_VOID_TEST__.simulateSlowFrames());
  await expect(page.locator('#fleet-lag')).toBeVisible();
  await page.locator('#fleet-pause').click();
  await expect(page.locator('#quality-reason')).toContainText('FPS');
  await page.locator('#quality-keep').click();
  await page.locator('#fleet-continue').click();
  await expect(page.locator('#fleet-lag')).toBeHidden();
});
