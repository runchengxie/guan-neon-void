import { expect, test } from '@playwright/test';

const TOKEN = 's3cret';

// Standalone admin page: external requests are stubbed, and /api/feedback GET
// answers based on the token so we can exercise both the rejected and the
// listed paths without a deployed backend.
test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => {
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
  await page.route(/\/api\/feedback/, (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('token') !== TOKEN) {
      return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'unauthorized' }) });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        count: 2,
        records: [
          { id: 'b', game: 'neon-void', text: '想要合作模式', at: '2026-07-24T10:00:00.000Z' },
          { id: 'a', game: 'neon-void', text: '画质再低点', at: '2026-07-23T09:00:00.000Z' },
        ],
      }),
    });
  });
});

function watchBrowserErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    // A handled non-2xx response (e.g. the intentional 401 for a wrong token)
    // makes the browser log a "Failed to load resource" line; that is expected
    // here and not a code defect, so ignore just that class of message.
    if (message.text().includes('Failed to load resource')) return;
    errors.push(`console: ${message.text()}`);
  });
  return errors;
}

test('admin page rejects a wrong token and lists feedback with the right one', async ({ page }, testInfo) => {
  const browserErrors = watchBrowserErrors(page);
  await page.goto('/feedback-admin.html');

  // wrong token -> error, no list
  await page.fill('#token', 'wrong');
  await page.click('#view');
  await expect(page.locator('#status')).toHaveClass(/err/);
  await expect(page.locator('#list li')).toHaveCount(0);

  // right token -> list rendered newest-first, count shown
  await page.fill('#token', TOKEN);
  await page.click('#view');
  await expect(page.locator('#status')).toHaveClass(/ok/);
  await expect(page.locator('#list li')).toHaveCount(2);
  await expect(page.locator('#list li').first()).toContainText('想要合作模式');
  await expect(browserErrors).toEqual([]);
  await testInfo.attach('wishpool-admin.png', { body: await page.screenshot(), contentType: 'image/png' });
});
