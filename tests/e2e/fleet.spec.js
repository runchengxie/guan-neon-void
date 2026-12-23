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
    for (const selector of ['#fleet-pause','#fleet-actions button:last-child','#fleet nav']) {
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
