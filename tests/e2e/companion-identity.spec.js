import { expect, test } from '@playwright/test';

test.describe.configure({ timeout: 90_000 });

test('@smoke XINGYU presets are default while the old presentation stays isolated', async ({ page }) => {
  const openCompanionTab = async () => {
    await page.locator('#btn-settings').click();
    await page.locator('.settings-tab[data-tab="companion"]').click();
  };

  await page.goto('/?e2e');
  await openCompanionTab();
  await expect(page.locator('#mission-copy')).toContainText('XINGYU');
  await expect(page.locator('#companion-concept-label')).toHaveText('XINGYU 预设');
  await expect(page.locator('.companion-mode-btn')).toHaveText(['羽·强袭', '语·修复', '雨·回收']);

  await page.goto('/?e2e&version=old');
  await openCompanionTab();
  await expect(page.locator('#companion-concept-label')).toHaveText('AI 战术化身');
  await expect(page.locator('.companion-mode-btn')).toHaveText(['强袭', '修复', '回收']);

  await page.goto('/?e2e');
  await openCompanionTab();
  for (const viewport of [
    { width: 375, height: 667 },
    { width: 667, height: 300 },
  ]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
    const settings = await page.locator('#settings').evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }));
    expect(
      settings.scrollHeight,
      `${viewport.width}x${viewport.height} preset settings should fit`,
    ).toBeLessThanOrEqual(settings.clientHeight + 1);

    for (const button of await page.locator('.companion-mode-btn').all()) {
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    }
  }
});
