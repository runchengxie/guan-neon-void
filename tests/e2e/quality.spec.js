import { expect, test } from './fixtures.js';

// Regression guard for the quality-tier pixel-ratio bug: applyPixelRatio capped
// the render ratio with Math.min(window.devicePixelRatio, cap). On the common
// dpr=1 desktop that clamped every tier to 1x, so ultra/high looked identical
// to low. The cap is now the tier's own pixelRatioCap (supersampling on low-dpr
// screens), and high-dpr screens keep the old behaviour. Playwright's Desktop
// Chrome profile uses deviceScaleFactor=1, which reproduces the buggy case.
test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => {
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
});

async function setQuality(page, quality) {
  await page.locator('#btn-settings').click();
  await page.locator('.settings-tab[data-tab="display"]').click();
  await page.locator(`.seg-btn[data-quality="${quality}"]`).click();
  await page.locator('#btn-settings-back').click();
  return page.evaluate(() => globalThis.__NEON_VOID_TEST__?.snapshot()?.renderPixelRatio);
}

test('quality tiers map to distinct render pixel ratios on a dpr=1 screen', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));

  await page.goto('/?e2e');

  const dpr = await page.evaluate(() => window.devicePixelRatio);
  expect(dpr, 'playwright desktop profile should render at dpr=1').toBe(1);

  const ratios = {
    ultra: await setQuality(page, 'ultra'),
    high: await setQuality(page, 'high'),
    low: await setQuality(page, 'low'),
  };

  expect(ratios.ultra).toBe(2);
  expect(ratios.high).toBe(1.5);
  expect(ratios.low).toBe(1);

  expect(ratios.ultra, 'ultra must supersample above native').toBeGreaterThan(1);
  expect(ratios.ultra, 'ultra must render sharper than high').toBeGreaterThan(ratios.high);
  expect(ratios.high, 'high must render sharper than low').toBeGreaterThan(ratios.low);

  // The ratio must land on the actual drawing buffer, not just the stored
  // setting: ultra should allocate a larger backing store than low.
  const bufferWidths = {};
  for (const quality of ['ultra', 'low']) {
    bufferWidths[quality] = await setQuality(page, quality).then(async () =>
      page.locator('canvas.game').evaluate((canvas) => canvas.width),
    );
  }
  expect(bufferWidths.ultra).toBeGreaterThan(bufferWidths.low);

  expect(errors).toEqual([]);
});

for (const action of ['keep', 'lower']) {
  test(`sustained low FPS lets the pilot ${action} quality while paused`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/?e2e&lang=en-US');
    await page.locator('#btn-settings').click();
    await page.locator('.settings-tab[data-tab="display"]').click();
    await expect(page.locator('[data-quality="ultra"]')).toHaveClass(/active/);
    await expect(page.locator('#set-saturn')).toHaveClass(/on/);
    await page.locator('#btn-settings-back').click();
    await page.locator('#btn-start').click();
    await page.waitForFunction(() => !!document.pointerLockElement);
    await page.evaluate(() => {
      globalThis.__NEON_VOID_TEST__.simulateSlowFrames();
      document.exitPointerLock();
    });
    await expect(page.locator('#quality-offer')).toBeVisible();
    for (const [width, height] of [[375, 667], [390, 844], [844, 390], [740, 320], [667, 300]]) {
      await page.setViewportSize({ width, height });
      for (const id of ['quality-lower', 'quality-keep', 'btn-resume', 'btn-quit']) {
        await expect(page.locator('#' + id)).toBeInViewport({ ratio: 1 });
      }
    }
    await page.locator('#quality-' + action).click();
    await expect(page.locator('#quality-offer')).toBeHidden();
    await page.reload();
    await page.locator('#btn-settings').click();
    await page.locator('.settings-tab[data-tab="display"]').click();
    const expected = action === 'keep' ? 'ultra' : 'high';
    await expect(page.locator(`[data-quality="${expected}"]`)).toHaveClass(/active/);
  });
}
