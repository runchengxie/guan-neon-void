import { expect, test } from '@playwright/test';

// Same-origin requests to the feedback Pages Function are stubbed so the UI
// test never depends on a deployed backend. External requests (Cloudflare
// analytics beacon, shared leaderboard API) are stubbed with empty success.
test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => {
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
  await page.route('/api/feedback', (route) => {
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
});

function watchBrowserErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

test('wish pool opens, accepts feedback and returns to menu', async ({ page }, testInfo) => {
  const browserErrors = watchBrowserErrors(page);
  await page.goto('/');
  await expect(page.locator('#menu')).toBeVisible();

  await page.click('#btn-wishpool');
  await expect(page.locator('#wishpool')).toBeVisible();
  await expect(page.locator('#menu')).toBeHidden();

  // empty submission is rejected without a network call
  const feedbackCalls = [];
  page.on('request', (req) => {
    if (req.url().includes('/api/feedback')) feedbackCalls.push(req);
  });
  await page.click('#btn-wp-submit');
  await expect(page.locator('#wp-status')).toHaveClass(/err/);
  expect(feedbackCalls).toHaveLength(0);

  // valid submission succeeds and clears the box
  await page.fill('#wp-text', '想要一个合作模式');
  await page.click('#btn-wp-submit');
  await expect(page.locator('#wp-status')).toHaveClass(/ok/);
  await expect(page.locator('#wp-text')).toHaveValue('');
  expect(feedbackCalls).toHaveLength(1);

  await page.click('#btn-wp-back');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(browserErrors).toEqual([]);
  await testInfo.attach('wishpool.png', { body: await page.screenshot(), contentType: 'image/png' });
});
