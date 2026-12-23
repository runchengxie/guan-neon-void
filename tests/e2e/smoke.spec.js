import { expect, test } from './fixtures.js';

// Check startup without relying on GPU speed or combat timing.
// Stub analytics and leaderboard requests to keep CI independent of external services.
test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => {
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
});

test('@smoke boots into the menu without errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto('/');
  await page
    .locator('#btn-start')
    .waitFor({ state: 'visible', timeout: 15_000 });
  await page.waitForSelector('canvas.game', { timeout: 15_000 });

  // Touch controls are gameplay-only: they must not clutter the homepage.
  expect(await page.locator('#touch-ui').isVisible()).toBe(false);

  expect(errors).toEqual([]);
});
