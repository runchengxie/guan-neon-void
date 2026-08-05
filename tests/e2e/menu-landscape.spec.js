import { expect, test } from '@playwright/test';

// 手机横屏主菜单一屏适配回归守卫。
// iPhone 15 横屏逻辑视口为 932×430，宽于旧的 max-width: 900px 手机档位，
// 曾落到桌面低高度布局导致菜单必须滚动、底部选项跑出屏幕。本测试断言
// 菜单整体无纵向滚动，且底部选项、两个启动按钮与章节跳转都在首屏内。
test.use({
  viewport: { width: 932, height: 430 },
  hasTouch: true,
  isMobile: true,
});

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => {
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
});

test('@smoke landscape: iPhone 15 (932×430) menu fits one screen', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto('/?e2e');

  // 整个菜单不得需要纵向滚动。
  const menuFit = await page.locator('#menu').evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }));
  expect(menuFit.scrollHeight, '932×430 横屏主菜单应无纵向滚动')
    .toBeLessThanOrEqual(menuFit.clientHeight + 1);

  // 底部选项、两个启动按钮与章节跳转都必须在首屏内完整可见。
  for (const selector of ['#theme-sel', '#mode-sel', '#btn-start', '#btn-start-story', '.chapter-picker-summary']) {
    const box = await page.locator(selector).boundingBox();
    expect(box, `${selector} 应在首屏内可见`).not.toBeNull();
    expect(box.y + box.height, `${selector} 底部不应超出视口`).toBeLessThanOrEqual(430);
  }

  expect(errors).toEqual([]);
});
