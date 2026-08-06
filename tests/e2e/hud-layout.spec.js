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
  await page.locator('#mode-sel button.mode-btn[data-mode="touch"]').click();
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

    const hangarFit = await page.locator('.hangar-entry-card').evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }));
    expect(
      hangarFit.scrollHeight,
      `${viewport.width}x${viewport.height} hangar content should not be clipped`,
    ).toBeLessThanOrEqual(hangarFit.clientHeight + 1);

    for (const selector of ['.hangar-entry-card', '.launch-card', '#mode-sel', '#theme-sel']) {
      const box = await page.locator(selector).boundingBox();
      expect(box, `${selector} should be visible`).not.toBeNull();
      expect(box.y, `${selector} should begin inside the viewport`).toBeGreaterThanOrEqual(0);
      expect(
        box.y + box.height,
        `${selector} should end inside the ${viewport.height}px viewport`,
      ).toBeLessThanOrEqual(viewport.height);
    }
  }

  await page.locator('#mode-sel button.mode-btn[data-mode="touch"]').click();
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

    for (const selector of ['.hangar-entry-card', '.launch-card', '#mode-sel', '#theme-sel']) {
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

test('mobile settings: AI and touch layout controls fit, persist, and mirror safely', async ({ page }) => {
  test.setTimeout(90_000);
  const activateTab = async (tab) => {
    await page.locator(`.settings-tab[data-tab="${tab}"]`).click();
  };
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

    await activateTab('input');
    for (const selector of [
      '.settings-body',
      '.touch-hand-btn[data-touch-hand="left"]',
      '#set-touch-size',
      '#set-touch-opacity',
    ]) {
      const box = await page.locator(selector).boundingBox();
      expect(box, `${selector} should be visible`).not.toBeNull();
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    }
    const settingsBack = await page.locator('#btn-settings-back').boundingBox();
    expect(settingsBack, '#btn-settings-back should be visible').not.toBeNull();
    expect(settingsBack.y).toBeGreaterThanOrEqual(0);
    expect(settingsBack.y + settingsBack.height).toBeLessThanOrEqual(viewport.height);

    await activateTab('companion');
    const assault = page.locator('.companion-mode-btn[data-companion-mode="assault"]');
    const salvage = page.locator('.companion-mode-btn[data-companion-mode="salvage"]');
    const assaultBox = await assault.boundingBox();
    expect(assaultBox, 'companion mode buttons should be visible').not.toBeNull();
    expect(assaultBox.y).toBeGreaterThanOrEqual(0);
    expect(assaultBox.y + assaultBox.height).toBeLessThanOrEqual(viewport.height);
    if (index === 0) {
      await expect(assault).toHaveClass(/active/);
      await salvage.click();
      await expect(salvage).toHaveClass(/active/);
      await activateTab('input');
      await page.locator('.touch-hand-btn[data-touch-hand="left"]').click();
      await page.locator('#set-touch-size').evaluate((element) => {
        element.value = '1.15';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.locator('#set-touch-opacity').evaluate((element) => {
        element.value = '0.65';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
    } else {
      await expect(salvage).toHaveClass(/active/);
      await activateTab('input');
      await expect(page.locator('.touch-hand-btn[data-touch-hand="left"]')).toHaveClass(/active/);
    }
  }

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('neonvoid.settings')));
  expect(stored.companionMode).toBe('salvage');
  expect(stored.touchHand).toBe('left');
  expect(stored.touchButtonScale).toBe(1.15);
  expect(stored.touchButtonOpacity).toBe(0.65);

  await page.reload();
  await page.locator('#btn-settings').click();
  await activateTab('companion');
  await expect(page.locator('.companion-mode-btn[data-companion-mode="salvage"]')).toHaveClass(/active/);
  await activateTab('input');
  await expect(page.locator('.touch-hand-btn[data-touch-hand="left"]')).toHaveClass(/active/);
  await expect(page.locator('#set-touch-size')).toHaveValue('1.15');
  await expect(page.locator('#set-touch-opacity')).toHaveValue('0.65');

  await page.locator('#btn-settings-back').click();
  await page.locator('#mode-sel button.mode-btn[data-mode="touch"]').click();
  await page.locator('#btn-start').click();
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().state === 'playing',
    null,
    { timeout: 15_000 },
  );

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
    { width: 667, height: 300 },
  ]) {
    await page.setViewportSize(viewport);
    const stick = await page.locator('#touch-stick').boundingBox();
    const skillCluster = await page.locator('#touch-buttons').boundingBox();
    const pause = await page.locator('#touch-pause').boundingBox();
    const weapons = await page.locator('#weapons').boundingBox();
    const radar = await page.locator('#radar').boundingBox();
    const panelBc = await page.locator('#panel-bc').boundingBox();

    expect(stick.x + stick.width / 2, 'left-hand actions should move the stick right')
      .toBeGreaterThan(viewport.width / 2);
    expect(skillCluster.x + skillCluster.width / 2, 'left-hand actions should sit left')
      .toBeLessThan(viewport.width / 2);
    expect(pause.x + pause.width / 2, 'pause should follow the left action rail')
      .toBeLessThan(viewport.width / 2);
    expect(weapons.x + weapons.width / 2, 'weapon selectors should follow the left action rail')
      .toBeLessThan(viewport.width / 2);
    expect(boxesOverlap(radar, stick), 'mirrored radar should clear the right-side stick').toBe(false);
    expect(boxesOverlap(pause, skillCluster), 'mirrored pause should clear the skill cluster').toBe(false);
    expect(boxesOverlap(weapons, panelBc), 'mirrored weapons should clear the status panel').toBe(false);
  }

  await expect(page.locator('body')).toHaveAttribute('data-touch-hand', 'left');
  expect(await page.locator('body').evaluate((body) => ({
    scale: body.style.getPropertyValue('--touch-button-scale'),
    opacity: body.style.getPropertyValue('--touch-control-opacity'),
  }))).toEqual({ scale: '1.15', opacity: '0.65' });
});
