import { devices, expect, test } from '@playwright/test';

// Regression guard for the mobile "select a skill → game freezes" bug:
// on touch devices the upgrade screen must NOT engage pointer lock (which
// swallows the on-screen controls), and after tapping a card the game must
// return to 'playing' with the touch UI still responsive.
test.use({ ...devices['Pixel 5'] });

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => {
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
});

function watchBrowserErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

test('@smoke mobile: tapping a skill card returns to play and keeps touch controls alive', async ({ page }) => {
  const browserErrors = watchBrowserErrors(page);
  await page.goto('/?e2e');

  // Force touch controls (also sets body.touch-mode so weapon chips become tappable).
  await page.locator('#mode-sel button.mode-btn[data-mode="touch"]').click();

  // Enter the battlefield.
  await page.locator('#btn-start').click();
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().state === 'playing',
    null,
    { timeout: 15_000 },
  );

  // Trigger the upgrade screen the same way an intermission would.
  await page.evaluate(() => globalThis.__NEON_VOID_TEST__.forceUpgrade());
  const card = page.locator('#upgrade-cards .up-card').first();
  await card.waitFor({ state: 'visible', timeout: 5_000 });

  // Tap a skill card to select (highlights it), then confirm with the button.
  await card.click();
  await page.locator('#up-confirm').click();

  // The freeze regression is caught by these assertions:
  const snap = await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot());
  expect(snap.state).toBe('playing');                 // not stuck on 'upgrade'
  expect(snap.upgradeVisible).toBe(false);            // overlay dismissed
  expect(snap.lockCalls).toBe(0);                     // upgrade must not lock pointer on touch
  expect(snap.locked).toBe(false);                    // and no pointer lock is engaged
  expect(browserErrors).toEqual([]);

  // Touch controls must still respond: tapping the missile chip switches weapon.
  await page.locator('#wpn-missile').click();
  const afterTap = await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot());
  expect(afterTap.weapon).toBe('missile');
});
