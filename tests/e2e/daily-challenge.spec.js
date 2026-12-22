import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

test('solo launch shows the UTC combo goal on a narrow touch screen', async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.fulfill({ body: '' }));
  await page.clock.setFixedTime(new Date('2026-12-21T23:59:59Z'));
  await page.goto('/?e2e');
  await page.locator('#btn-start').tap();
  const banner = page.locator('#banner.show');
  await expect(banner.locator('#banner-main')).toHaveText('今日目标 · 3 连击');
  await expect(banner.locator('#banner-sub')).toContainText('4 秒');
  await expect(banner).toBeInViewport({ ratio: 1 });

  await page.locator('#touch-pause').tap();
  await page.clock.setFixedTime(new Date('2026-12-22T00:00:01Z'));
  await page.locator('#btn-quit').tap();
  await page.locator('#btn-start').tap();
  await expect(banner.locator('#banner-main')).toHaveText('今日目标 · 4 连击');
});
