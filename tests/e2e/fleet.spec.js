import { expect, test } from './fixtures.js';

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.fulfill({ status: 200, body: '' }));
  await page.goto('/?e2e&lang=en-US');
});

test('carrier orders, combat and pause stay separate from Solo', async ({ page }) => {
  await page.locator('#btn-fleet').click();
  await page.locator('#fleet-continue').press('Enter');
  await expect(page.locator('#fleet-wings')).toHaveText('2/6');
  await page.locator('#fleet-aim').click();
  await expect(page.locator('#fleet-gun')).toHaveText('Ready');
  await page.locator('#fleet-aim').click({ button: 'right' });
  await expect(page.locator('#fleet-gun')).toHaveText(/\ds/);
  const first = page.locator('#fleet-actions button').first();
  await page.locator('#fleet [data-tab=build]').click();
  await first.click();
  await expect(page.locator('#fleet-wings')).toHaveText('3/6');
  await page.locator('#fleet [data-tab=power]').click();
  await first.click();
  await expect(first).toContainText('35%');
  await page.locator('#fleet-pause').click();
  await expect(page.locator('#fleet-heading')).toHaveText('On standby');
  await page.keyboard.press('Escape');
  await expect(page.locator('#fleet-modal')).toBeHidden();
  await page.keyboard.press('Escape');
  await page.locator('#fleet-exit').click();
  await expect(page.locator('#btn-start')).toBeVisible();
});

test('free cursor orbits only on right drag, freezes for orders, survives tactical view and resets at the stern', async ({ page }) => {
  await page.locator('#btn-fleet').click();
  await page.locator('#fleet-continue').click();
  const arrow = page.locator('#fleet-bearing');
  const orders = page.locator('#fleet-orders');
  const home = await arrow.getAttribute('style');
  await page.mouse.move(520, 320);
  await page.mouse.move(730, 320, { steps: 3 });
  await expect(arrow).toHaveAttribute('style', home);
  await page.mouse.down();
  await page.mouse.move(520, 320);
  await page.mouse.up();
  await expect(arrow).toHaveAttribute('style', home);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(730, 320, { steps: 3 });
  await page.mouse.up({ button: 'right' });
  await expect(page.locator('#fleet-gun')).toHaveText('Ready');
  const turned = await arrow.getAttribute('style');
  expect(turned).not.toBe(home);
  await page.keyboard.down('Shift');
  await expect(orders).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(560, 300);
  await page.mouse.up({ button: 'right' });
  await expect(arrow).toHaveAttribute('style', turned);
  await page.keyboard.up('Shift');
  await expect(orders).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('v');
  await expect(arrow).toHaveAttribute('style', home);
  await page.keyboard.press('v');
  await expect(arrow).toHaveAttribute('style', turned);
  await page.keyboard.press('r');
  await expect(arrow).toHaveAttribute('style', home);
  await orders.click();
  const pinned = await arrow.getAttribute('style');
  await page.mouse.move(540, 320);
  await expect(arrow).toHaveAttribute('style', pinned);
  await expect(page.locator('#fleet-gun')).toHaveText('Ready');
  await page.keyboard.press('Escape');
  await expect(orders).toHaveAttribute('aria-pressed', 'false');
});

test.describe('touch orders', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 667 } });
  test('swiping or tapping the battlefield never spends a shot', async ({ page }) => {
    await page.locator('#btn-fleet').tap();
    await page.locator('#fleet-continue').tap();
    const arrow = page.locator('#fleet-bearing');
    const initial = await arrow.getAttribute('style');
    const session = await page.context().newCDPSession(page);
    for (const [type, x] of [['touchStart', 150], ['touchMove', 200], ['touchEnd', 0]]) {
      await session.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y: 300 }] : [] });
    }
    await session.detach();
    await expect(arrow).not.toHaveAttribute('style', initial);
    await page.touchscreen.tap(190, 300);
    await expect(page.locator('#fleet-gun')).toHaveText('Ready');
    await page.locator('#fleet-fire').tap();
    await expect(page.locator('#fleet-gun')).toHaveText(/\ds/);
  });
});

test('helm accepts keyboard and pointer input and stops on pause', async ({ page }) => {
  await page.locator('#btn-fleet').click();
  await page.locator('#fleet-continue').click();
  const readout = page.locator('#fleet-speed');
  await page.keyboard.down('e');
  await expect(readout).toHaveText(/↕ [1-9]/);
  await page.keyboard.press('Escape');
  await page.keyboard.up('e');
  await page.keyboard.press('Escape');
  await expect(readout).toHaveText(/^0 m/);
  await page.keyboard.press('v');
  await expect(page.locator('#fleet-camera')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-drive=KeyW]').hover();
  await page.mouse.down();
  await expect(readout).toHaveText(/^[1-9]/);
  await page.mouse.move(10, 10);
  await page.mouse.up();
  await expect(readout).toHaveText(/^0 m/);
});

test('launch orders remain reachable on narrow decks', async ({ page }) => {
  await page.setViewportSize({width:375,height:667});
  await page.locator('#btn-fleet').click();
  await page.locator('#fleet-continue').click();
  await page.locator('#fleet [data-tab=build]').click();
  for (const [width,height] of [[375,667],[844,390],[667,300]]) {
    await page.setViewportSize({width,height});
    for (const selector of ['#fleet-pause','#fleet-actions button:last-child','#fleet nav','#fleet-home','#fleet-orders','#fleet-fire']) {
      await expect(page.locator(selector)).toBeInViewport({ratio:0.99});
    }
  }
});

test('idle portrait respects contact, expression and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.locator('#btn-call-crew').click();
  await page.locator('[data-contact=assault]').click();
  const motion = page.locator('#crew-motion');
  await expect(motion).toBeVisible();
  const box = await page.locator('#crew-portrait').boundingBox();
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 3);
  await expect(motion.locator('image')).toHaveAttribute('style', /translate/);
  await page.locator('[data-mood=smile]').click();
  await expect(motion).toBeHidden();
  await page.locator('[data-mood=neutral]').click();
  await expect(motion).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(motion).toBeHidden();
  await page.locator('[data-contact=repair]').click();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(motion).toBeHidden();
});
