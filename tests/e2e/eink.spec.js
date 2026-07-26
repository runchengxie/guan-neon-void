import { expect, test } from '@playwright/test';

// The e-ink ("纯白") world applies a post ink pass (bloom off, composer forced).
// This guards that toggling to the light theme and playing does not throw on the
// WebGL path — ShaderPass compile, composer rebuild, and theme re-apply must be
// crash-free. Aesthetics themselves are reviewed by a human; this only proves
// the path runs.
test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => {
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
});

test('@smoke e-ink: light theme boots and plays without errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto('/?e2e');

  // Toggle the pure-white (e-ink) theme. Fire via JS .click() so a short
  // viewport can't block the menu button (the menu has no scroll container).
  await page.evaluate(() => document.querySelector('button.theme-btn[data-theme="light"]').click());
  await page.evaluate(() => document.querySelector('#btn-start').click());

  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().state === 'playing',
    null,
    { timeout: 15_000 },
  );

  // The canvas must remain present and the renderer alive (no thrown shader errors).
  await expect(page.locator('canvas.game')).toBeVisible();
  expect(errors).toEqual([]);
});
