import { expect, test } from './fixtures.js';

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.fulfill({ status: 200, body: '' }));
});

test('@smoke losing focus releases the pointer until the pilot resumes', async ({ page }) => {
  await page.goto('/?e2e');
  await page.locator('#btn-start').click();
  await page.waitForFunction(() => !!document.pointerLockElement);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.locator('#btn-resume')).toBeVisible();
  await page.waitForFunction(() => !document.pointerLockElement);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#btn-resume')).toBeVisible();
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();
  await page.locator('#btn-resume').click();
  await page.waitForFunction(() => !!document.pointerLockElement);
  await expect(page.locator('#btn-resume')).toBeHidden();
  await page.evaluate(() => document.exitPointerLock());
  await page.locator('#btn-quit').click();
  await expect(page.locator('#btn-start')).toBeVisible();
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();
});

test('Enter on Skip leaves a selected upgrade unequipped', async ({ page }) => {
  await page.goto('/?e2e');
  await page.locator('#btn-start').click();
  const before = await page.evaluate(() => {
    const game = globalThis.__NEON_VOID_TEST__;
    const stacks = game.snapshot().upgrades;
    game.forceUpgrade();
    return stacks;
  });
  await page.keyboard.press('Digit1');
  await expect(page.locator('#up-confirm')).toBeEnabled();
  await page.locator('#up-skip').press('Enter');
  await expect(page.locator('#up-skip')).toBeHidden();
  expect(await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot().upgrades)).toEqual(before);
});

test('Enter on a focused menu button activates only that button', async ({ page }) => {
  await page.goto('/?e2e');
  await expect(page.locator('#btn-settings')).toBeVisible();
  await page.locator('#btn-settings').focus();
  await expect(page.locator('#btn-settings')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#btn-settings-back')).toBeVisible();
  expect(await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot().state)).toBe('menu');
});

test('skipping a replay counts for the next Story start in the same tab', async ({ page }) => {
  // The normal first-run decision is bypassed under ?e2e.
  await page.goto('/');
  await page.locator('#btn-rewatch').click();
  await expect(page.locator('#btn-skip-prologue')).toBeVisible();
  await page.keyboard.press('KeyP');
  await page.locator('#btn-start-story').click();
  await expect(page.locator('#btn-skip-prologue')).toBeHidden();
  await page.locator('#ui-wave').filter({ hasText: /^1$/ }).waitFor();
  await expect(page.locator('#comm-text')).toContainText('第一盏航标');
});

test('quitting a paused lesson removes its controls before the next launch', async ({ page }) => {
  await page.goto('/');
  await page.locator('#btn-start-story').click();
  await expect(page.locator('#btn-skip-prologue')).toBeVisible();
  await page.waitForFunction(() => !!document.pointerLockElement);
  await page.evaluate(() => document.exitPointerLock());
  await page.locator('#btn-quit').click();
  await expect(page.locator('#btn-skip-prologue')).toBeHidden();
  await page.locator('#btn-start-story').click();
  await page.locator('#ui-wave').filter({ hasText: /^1$/ }).waitFor();
  await expect(page.locator('#comm-text')).toContainText('第一盏航标');
});

test('a first-wave defeat returns to Story with either retry control', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/?e2e');
  await page.locator('#btn-start-story').click();
  for (const retry of ['keyboard', 'button']) {
    // The wingmate control updates during flight. Wait for the first wave,
    // including the initial shader compilation on software renderers.
    await page.waitForFunction(() => globalThis.__NEON_VOID_TEST__.snapshot().enemyWave === 1);
    await expect(page.locator('#desk-ai')).toBeVisible();
    await page.evaluate(() => globalThis.__NEON_VOID_TEST__.forceGameOver());
    // The death sequence advances in simulation time before the rescue dialogue opens.
    await page.waitForFunction(() => globalThis.__NEON_VOID_TEST__.snapshot().state === 'story');
    await expect(page.locator('#story-text')).toBeVisible();
    expect.soft(await page.locator('#story-text').innerText()).not.toMatch(/航标重新亮了|六位首领|黑洞另一侧|睡莲湾/);
    const next = page.locator('#story-continue');
    await next.evaluate(button => {
      // Record focus before layout gets a chance to detach a hidden control.
      button.addEventListener('click', () => {
        globalThis.__NEON_VOID_TEST__.staleFocus = document.activeElement === button;
      }, { once: true });
    });
    await next.click();
    expect(await page.evaluate(() => globalThis.__NEON_VOID_TEST__.staleFocus)).toBe(false);
    await expect(page.locator('#btn-retry')).toBeVisible();
    if (retry === 'keyboard') await page.keyboard.press('Enter');
    else await page.locator('#btn-retry').click();
    await expect(page.locator('#desk-ai')).toBeVisible();
  }
});

test('Enter keeps Solo pilots in Solo after defeat', async ({ page }) => {
  await page.goto('/?e2e');
  await page.locator('#btn-start').click();
  await page.evaluate(() => globalThis.__NEON_VOID_TEST__.forceGameOver());
  await page.waitForFunction(() => globalThis.__NEON_VOID_TEST__.snapshot().state === 'gameover');
  await expect(page.locator('#btn-retry')).toBeVisible();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => globalThis.__NEON_VOID_TEST__.snapshot().state === 'playing');
  await expect(page.locator('#banner-main')).toContainText('今日目标');
  await expect(page.locator('#desk-ai')).toBeHidden();
});
