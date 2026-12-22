import { expect, test } from '@playwright/test';
import sharp from 'sharp';

// A visible canvas can still be blank or have an incorrect output transfer.
// Sample the displayed palette without pinning the moving scene to a snapshot.
async function inkCoverage(page) {
  const rgb = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer();
  let paper = 0;
  let ink = 0;
  for (let i = 0; i < rgb.length; i += 3) {
    const r = rgb[i], g = rgb[i + 1], b = rgb[i + 2];
    if (Math.abs(r - 243) <= 2 && Math.abs(g - 241) <= 2 && Math.abs(b - 234) <= 2) paper++;
    if (Math.abs(r - 18) <= 2 && Math.abs(g - 21) <= 2 && Math.abs(b - 25) <= 2) ink++;
  }
  return { paper, ink, pixels: rgb.length / 3 };
}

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

  await expect(page.locator('canvas.game')).toBeVisible();
  // Let the first combat frame reach the compositor before capturing it once.
  await page.evaluate(() => new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
  const { paper, ink, pixels } = await inkCoverage(page);
  console.log('E-ink coverage', { paper, ink, pixels });
  expect(paper / pixels).toBeGreaterThan(0.15);
  expect(ink).toBeGreaterThan(100);
  expect(errors).toEqual([]);
});
