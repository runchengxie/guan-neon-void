
import { expect, test } from '@playwright/test';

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

test('autotest reaches a stable running state', async ({ page }, testInfo) => {
  const browserErrors = watchBrowserErrors(page);
  await page.goto('/?autotest&metrics&wave=1');
  await page.waitForFunction(() => globalThis.__NEON_VOID_TEST__?.snapshot().passed, null, {
    timeout: 25_000,
  });
  const snapshot = await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot());
  await attachScreenshot(page, testInfo, 'autotest-running.png');

  expect(snapshot.failure).toBeNull();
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
  await page.waitForFunction(() => globalThis.__NEON_VOID_TEST__?.snapshot().passed, null, {
    timeout: 25_000,
  });
  await page.waitForTimeout(30_000);
  const snapshot = await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot());
  await attachScreenshot(page, testInfo, 'autotest-soak.png');

  expect(snapshot.metrics.frames).toBeGreaterThan(100);
  expect(snapshot.metrics.poolMisses).toEqual({});
  expect(snapshot.metrics.peakSeparationChecks).toBeLessThanOrEqual(120);
  expect(browserErrors).toEqual([]);
});
