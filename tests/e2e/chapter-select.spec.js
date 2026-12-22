import { expect, test } from '@playwright/test';

// Guard against dropping startWave as the chapter selection passes through game.start.
test.describe.configure({ timeout: 60_000 });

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

test('@smoke chapter select starts at the chosen chapter wave', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto('/?e2e');
  await page.locator('#btn-chapter-select').click();
  await page.locator('#chapter-grid').waitFor({ state: 'visible', timeout: 10_000 });

  // Chapter two starts synchronously. Its recap plays over combat, so there is
  // no skip dialog to wait for. Read the wave before the 2.2 s countdown runs.
  const chapterTwo = page.locator('.chapter-go').nth(1);
  await expect(chapterTwo).toBeVisible();
  await chapterTwo.evaluate(button => {
    button.addEventListener('click', () => {
      globalThis.__NEON_VOID_TEST__.chapterStart = globalThis.__NEON_VOID_TEST__.snapshot();
    }, { once: true });
  });
  await chapterTwo.click();
  const start = await page.evaluate(() => globalThis.__NEON_VOID_TEST__.chapterStart);
  expect(start).toMatchObject({ state: 'playing', enemyWave: 5, visualChapter: 1 });
  await expect.poll(() => page.evaluate(
    () => globalThis.__NEON_VOID_TEST__.snapshot().visualChapter,
  )).toBe(1);

  expect(errors).toEqual([]);
});
