import { expect, test } from '@playwright/test';

test.describe.configure({ timeout: 90_000 });

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('neonvoid.prologueSeen', '1');
    localStorage.setItem('neonvoid.prologueSeen.presets', '1');
  });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => {
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
});

test('@smoke touch AI selector cycles, expands, and preserves quick missiles', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto('/?e2e');
  await page.locator('#mode-sel button.mode-btn[data-mode="touch"]').click();
  await page.locator('#btn-start-story').click();
  // 从第一章开局会重播序章（即便之前看过），这里显式跳过以聚焦触屏 AI 逻辑。
  const skip = page.locator('#story-skip');
  if (await skip.count()) {
    await skip.click({ timeout: 5000 }).catch(() => {});
  }
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().state === 'playing',
    null,
    { timeout: 15_000 },
  );

  const ai = page.locator('#touch-ai');
  await expect(ai).toBeVisible();
  await expect(page.locator('.touch-missile')).toHaveCount(0);
  expect((await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot())).companionMode)
    .toBe('assault');

  await ai.tap();
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().companionMode === 'repair',
  );
  await expect(ai).toHaveAttribute('data-mode', 'repair');
  // 修复僚机在场：护盾条染紫并点亮角标。
  await expect(page.locator('#shield-boost-badge')).toBeVisible();
  expect((await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot())).shieldBoosted)
    .toBe(true);

  const aiBox = await ai.boundingBox();
  await page.mouse.move(aiBox.x + aiBox.width / 2, aiBox.y + aiBox.height / 2);
  await page.mouse.down();
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().aiSelectorOpen === true,
  );
  await expect(page.locator('#touch-ai-menu')).toBeVisible();
  await page.mouse.up();
  await page.locator('.touch-ai-option[data-mode="salvage"]').click();
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().companionMode === 'salvage',
  );
  await expect(page.locator('#touch-ai-menu')).toBeHidden();
  // 切离修复模式：护盾角标熄灭。
  await expect(page.locator('#shield-boost-badge')).toBeHidden();
  expect((await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot())).shieldBoosted)
    .toBe(false);

  const missile = page.locator('#wpn-missile');
  const missileBox = await missile.boundingBox();
  await page.mouse.move(
    missileBox.x + missileBox.width / 2,
    missileBox.y + missileBox.height / 2,
  );
  await page.mouse.down();
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().quickMissileHeld === true,
  );
  const held = await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot());
  expect(held.weapon).toBe('pulse');
  await expect(missile).toHaveClass(/quick-fire/);
  await page.mouse.up();
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().quickMissileHeld === false,
  );

  await missile.tap();
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().weapon === 'missile',
  );

  await page.keyboard.press('KeyF');
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().companionMode === 'assault',
  );
  expect(errors).toEqual([]);
});
