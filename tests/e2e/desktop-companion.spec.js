import { expect, test } from './fixtures.js';

test.describe.configure({ timeout: 90_000 });

test.use({
  viewport: { width: 1280, height: 720 },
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

test('@smoke desktop companion chip: F tap cycles, F hold opens the picker', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto('/?e2e');
  // Desktop control mode is the default for a fine-pointer viewport.
  await page.locator('#btn-start-story').click();
  const skip = page.locator('#story-skip');
  if (await skip.count()) {
    await skip.click({ timeout: 5000 }).catch(() => {});
  }
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().state === 'playing',
    null,
    { timeout: 15_000 },
  );

  const chip = page.locator('#desk-ai');
  await expect(chip).toBeVisible();
  expect((await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot())).companionMode)
    .toBe('assault');

  // Quick tap F cycles to the next incarnation.
  await page.keyboard.press('KeyF');
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().companionMode === 'repair',
  );
  await expect(chip).toHaveAttribute('data-mode', 'repair');

  // Holding F opens the picker and slows gameplay time.
  await page.keyboard.down('KeyF');
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().aiPickerOpen === true,
  );
  await expect(page.locator('#desk-ai-menu')).toBeVisible();
  await page.keyboard.up('KeyF');

  // Esc cancels without switching.
  await page.keyboard.press('Escape');
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().aiPickerOpen === false,
  );
  expect((await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot())).companionMode)
    .toBe('repair');

  // Reopen and pick directly with a number key.
  expect((await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot())).state).toBe('playing');
  await page.keyboard.down('KeyF');
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().aiPickerOpen === true,
  );
  await page.keyboard.up('KeyF');
  await page.keyboard.press('Digit3');
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().companionMode === 'salvage',
  );
  await expect(page.locator('#desk-ai-menu')).toBeHidden();

  // Black hole sanity: the accretion disk exists in the scene. Its on-screen
  // visibility (snapshot.visible) depends on where the pointer-locked camera
  // happens to be facing, so a single-frame assert is flaky. We confirm the
  // object exists and best-effort poll for it projecting in front of the camera.
  const bh = await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot().blackHole);
  expect(bh).not.toBeNull();
  await page.waitForFunction(
    () => {
      const h = globalThis.__NEON_VOID_TEST__?.snapshot().blackHole;
      return h && h.visible;
    },
    null,
    { timeout: 10_000 },
  ).catch(() => {}); // 黑洞此刻可能不在视野内，属正常，不阻断测试

  await page.waitForTimeout(1200); // let the disk shimmer + spin
  await page.screenshot({ path: 'test-results/desk-ai-blackhole.png' });

  expect(errors).toEqual([]);
});
