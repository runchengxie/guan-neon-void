import { expect, test } from '@playwright/test';

// Regression guard for two landscape-phone HUD overlaps reported in the field:
//   1) weapon chips (1/2/3/火力) sitting on top of the centred status panel
//      (结构/护盾/能量/僚机).
//   2) the pause button (top-right) overlapping the right-thumb skill cluster
//      (闪避/热诱/新星/AI/推进).
// Both are caught by asserting the relevant bounding boxes do NOT intersect.
// Viewport is a typical phone landscape: width > 760px and height <= 520px, so
// the @media (orientation: landscape) and (max-height: 520px) rules apply.
test.use({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
});

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => {
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
});

// Two axis-aligned boxes overlap unless one is strictly to the left/right/above/
// below the other. A 1px slack tolerates sub-pixel rounding without masking a
// real overlap. A missing box can't prove "no overlap", so treat it as overlap.
function boxesOverlap(a, b, slack = 1) {
  if (!a || !b) return true;
  return !(
    a.x + a.width + slack <= b.x ||
    b.x + b.width + slack <= a.x ||
    a.y + a.height + slack <= b.y ||
    b.y + b.height + slack <= a.y
  );
}

test('@smoke landscape: HUD does not overlap (weapons vs status, pause vs skills)', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto('/?e2e');

  const menuFit = await page.locator('#menu').evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }));
  expect(menuFit.scrollHeight, 'landscape menu should fit without vertical scrolling')
    .toBeLessThanOrEqual(menuFit.clientHeight + 1);
  const themeSelector = await page.locator('#theme-sel').boundingBox();
  expect(themeSelector, 'visual style selector should be visible in the first screen').not.toBeNull();
  expect(themeSelector.y + themeSelector.height).toBeLessThanOrEqual(390);

  // Force touch controls (sets body.touch-mode so the landscape touch rules
  // run). The compact launch deck keeps every menu option in this first screen.
  await page.locator('button.mode-btn[data-mode="touch"]').click();
  await page.locator('#btn-start').click();

  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().state === 'playing',
    null,
    { timeout: 15_000 },
  );

  const panelBc = await page.locator('#panel-bc').boundingBox();
  const weapons = await page.locator('#weapons').boundingBox();
  const pause = await page.locator('#touch-pause').boundingBox();
  const skillCluster = await page.locator('#touch-buttons').boundingBox();

  // 1) weapon chips must not sit on top of the status panel
  expect(
    boxesOverlap(weapons, panelBc),
    'weapons should not overlap the status panel (结构/护盾/能量/僚机)',
  ).toBe(false);

  // 2) pause button must not overlap the right-thumb skill cluster
  expect(
    boxesOverlap(pause, skillCluster),
    'pause must not overlap the skill cluster (闪避/热诱/新星/…)',
  ).toBe(false);

  expect(errors).toEqual([]);
});

test('short landscape: lobby and thumb zones stay unclipped and separated', async ({ page }) => {
  const viewports = [
    { width: 740, height: 320 },
    { width: 667, height: 300 },
  ];
  await page.setViewportSize(viewports[0]);
  await page.goto('/?e2e');

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);

    const hangarFit = await page.locator('.hangar-card').evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }));
    expect(
      hangarFit.scrollHeight,
      `${viewport.width}x${viewport.height} hangar content should not be clipped`,
    ).toBeLessThanOrEqual(hangarFit.clientHeight + 1);

    for (const selector of ['.hangar-card', '.launch-card', '#mode-sel', '#theme-sel']) {
      const box = await page.locator(selector).boundingBox();
      expect(box, `${selector} should be visible`).not.toBeNull();
      expect(box.y, `${selector} should begin inside the viewport`).toBeGreaterThanOrEqual(0);
      expect(
        box.y + box.height,
        `${selector} should end inside the ${viewport.height}px viewport`,
      ).toBeLessThanOrEqual(viewport.height);
    }
  }

  await page.locator('button.mode-btn[data-mode="touch"]').click();
  await page.locator('#btn-start').click();
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().state === 'playing',
    null,
    { timeout: 15_000 },
  );

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    const panelBc = await page.locator('#panel-bc').boundingBox();
    const weapons = await page.locator('#weapons').boundingBox();
    const radar = await page.locator('#radar').boundingBox();
    const stick = await page.locator('#touch-stick').boundingBox();
    const pause = await page.locator('#touch-pause').boundingBox();
    const skillCluster = await page.locator('#touch-buttons').boundingBox();

    for (const [name, box] of [
      ['status panel', panelBc],
      ['weapons', weapons],
      ['radar', radar],
      ['touch stick', stick],
      ['pause', pause],
      ['skill cluster', skillCluster],
    ]) {
      expect(box, `${name} should be visible at ${viewport.width}x${viewport.height}`).not.toBeNull();
      expect(box.y, `${name} should start inside the viewport`).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, `${name} should end inside the viewport`)
        .toBeLessThanOrEqual(viewport.height);
    }

    expect(boxesOverlap(weapons, panelBc), 'weapons should clear the status panel').toBe(false);
    expect(boxesOverlap(radar, stick), 'radar should clear the movement stick').toBe(false);
    expect(boxesOverlap(pause, skillCluster), 'pause should clear the skill cluster').toBe(false);
    expect(boxesOverlap(weapons, skillCluster), 'weapons should clear the skill cluster').toBe(false);
  }
});

test('portrait: compact launch deck keeps every menu control in the first screen', async ({ page }) => {
  const viewports = [
    { width: 390, height: 844 },
    { width: 375, height: 667 },
  ];
  await page.setViewportSize(viewports[0]);
  await page.goto('/?e2e');

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);

    const menuFit = await page.locator('#menu').evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }));
    expect(
      menuFit.scrollHeight,
      `${viewport.width}x${viewport.height} portrait menu should fit without vertical scrolling`,
    ).toBeLessThanOrEqual(menuFit.clientHeight + 1);

    for (const selector of ['.hangar-card', '.launch-card', '#mode-sel', '#theme-sel']) {
      const box = await page.locator(selector).boundingBox();
      expect(box, `${selector} should be visible`).not.toBeNull();
      expect(box.y, `${selector} should begin inside the viewport`).toBeGreaterThanOrEqual(0);
      expect(
        box.y + box.height,
        `${selector} should end inside the ${viewport.height}px viewport`,
      ).toBeLessThanOrEqual(viewport.height);
    }
  }
});

test('mobile settings: AI incarnation switch fits one screen and persists', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/?e2e');
  await page.locator('#btn-settings').click();

  for (const [index, viewport] of [
    { width: 375, height: 667 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
    { width: 740, height: 320 },
    { width: 667, height: 300 },
  ].entries()) {
    await page.setViewportSize(viewport);

    const settingsFit = await page.locator('#settings').evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }));
    expect(
      settingsFit.scrollHeight,
      `${viewport.width}x${viewport.height} settings should fit without vertical scrolling`,
    ).toBeLessThanOrEqual(settingsFit.clientHeight + 1);

    for (const selector of ['.settings-body', '.wingman-mode-btn[data-wingman-mode="assault"]', '#btn-settings-back']) {
      const box = await page.locator(selector).boundingBox();
      expect(box, `${selector} should be visible`).not.toBeNull();
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    }

    const assault = page.locator('.wingman-mode-btn[data-wingman-mode="assault"]');
    const salvage = page.locator('.wingman-mode-btn[data-wingman-mode="salvage"]');
    if (index === 0) {
      await expect(assault).toHaveClass(/active/);
      await salvage.click();
      await expect(salvage).toHaveClass(/active/);
    } else {
      await expect(salvage).toHaveClass(/active/);
    }
  }

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('neonvoid.settings')));
  expect(stored.wingmanMode).toBe('salvage');

  await page.reload();
  await page.locator('#btn-settings').click();
  await expect(page.locator('.wingman-mode-btn[data-wingman-mode="salvage"]')).toHaveClass(/active/);
});
