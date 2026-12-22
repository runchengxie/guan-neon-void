import { expect, test } from '@playwright/test';

// 复现关卡选择失效：点选某章后应从该章起始波次开局，而不是总从第 1 波开始。
// 修复前 game.start 的包装层吞掉 startWave，开局波次会回到 1。
// 这里点选第二章（起始波次 6），断言开局瞬间 enemies.wave 已是 5（即下一波为 6），
// 不依赖实时波次推进，避免 headless 下 rAF 节流导致的抖动。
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

  // 第二章起始波次为 6（src/chapters.ts）。
  const goButtons = page.locator('.chapter-go');
  await expect(goButtons.nth(1)).toBeVisible();
  await goButtons.nth(1).click();

  const skip = page.locator('#story-skip');
  if (await skip.count()) {
    await skip.click({ timeout: 5000 }).catch(() => {});
  }

  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().state === 'playing',
    null,
    { timeout: 15_000 },
  );

  // 开局瞬间 enemies.wave 已被 startWaves 设为 startWave - 1。
  const enemyWave = await page.evaluate(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().enemyWave,
  );
  expect(enemyWave).toBe(5);
  await expect.poll(() => page.evaluate(
    () => globalThis.__NEON_VOID_TEST__.snapshot().visualChapter,
  )).toBe(1);

  expect(errors).toEqual([]);
});
