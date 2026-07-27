import { expect, test } from '@playwright/test';

// 快而稳的冒烟测试：仅验证页面能启动、画布已挂载、无控制台报错。
// 不依赖 GPU 帧率，也不触发任何战斗逻辑，适合接在 pre-push。
// 第三方请求（Cloudflare 分析、排行榜 API）必须打桩，否则外部网络抖动会
// 让冒烟在 pre-push 里偶发失败，参照 autotest.spec.js 的做法。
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
