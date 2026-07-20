import { expect, test } from '@playwright/test';

// Third-party endpoints (Cloudflare analytics beacon, shared leaderboard API)
// must not make the smoke test depend on external network availability, so
// stub every non-local request with an empty success response.
test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => {
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
});

async function attachScreenshot(page, testInfo, name) {
  await testInfo.attach(name, {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
}

function watchBrowserErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

async function waitForAutotestResult(page) {
  await page.waitForFunction(() => {
    const snapshot = globalThis.__NEON_VOID_TEST__?.snapshot();
    return snapshot?.passed || snapshot?.failure;
  }, null, { timeout: 25_000 });
  return page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot());
}

test('autotest reaches a stable running state', async ({ page }, testInfo) => {
  const browserErrors = watchBrowserErrors(page);
  await page.goto('/?autotest&metrics&wave=1');
  const snapshot = await waitForAutotestResult(page);
  await attachScreenshot(page, testInfo, 'autotest-running.png');

  expect(snapshot.failure).toBeNull();
  expect(snapshot.passed).toBe(true);
  expect(snapshot.state).not.toBe('menu');
  expect(snapshot.wave).toBeGreaterThanOrEqual(1);
  expect(snapshot.frames).toBeGreaterThan(10);
  expect(snapshot.metrics.poolMisses).toEqual({});
  expect(snapshot.aliveEnemies + snapshot.queuedEnemies).toBeGreaterThan(0);
  expect(browserErrors).toEqual([]);
});

test('@soak records a 30 second runtime baseline', async ({ page }, testInfo) => {
  test.setTimeout(75_000);
  const browserErrors = watchBrowserErrors(page);
  await page.goto('/?autotest&metrics&wave=10');
  const initialSnapshot = await waitForAutotestResult(page);
  expect(initialSnapshot.failure).toBeNull();
  expect(initialSnapshot.passed).toBe(true);

  await page.waitForTimeout(30_000);
  const snapshot = await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot());
  await attachScreenshot(page, testInfo, 'autotest-soak.png');

  expect(snapshot.metrics.frames).toBeGreaterThan(100);
  expect(snapshot.metrics.poolMisses).toEqual({});
  expect(snapshot.metrics.peakSeparationChecks).toBeLessThanOrEqual(120);
  expect(browserErrors).toEqual([]);
});
