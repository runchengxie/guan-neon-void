import { expect, test } from './fixtures.js';

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.fulfill({ status: 200, body: '' }));
  await page.addInitScript(() => {
    localStorage.setItem('neonvoid.settings', JSON.stringify({ companionMode: 'repair' }));
  });
});

test.describe('High density hangar preview', () => {
  test.use({ deviceScaleFactor: 2 });
  test('a hidden preview never scales its backing buffer during resize', async ({ page }) => {
    await page.goto('/?e2e');
    await page.locator('#btn-start').waitFor();
    const sizes = await page.locator('#hangar-canvas').evaluate(canvas => {
      const before = [canvas.width, canvas.height];
      window.dispatchEvent(new Event('resize'));
      return [before, [canvas.width, canvas.height]];
    });
    expect(sizes[1]).toEqual(sizes[0]);
  });
});

const portraitList = ['assault', 'repair', 'salvage', 'navigator'];

test('Tab and Space reach the crew without starting a flight', async ({ page }) => {
  await page.goto('/?e2e');
  await page.locator('#btn-call-crew').click();
  await expect(page.locator('#btn-crew')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-hangar-back')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-contact=assault]')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.locator('#crew-name')).toHaveText('星羽');
  await page.keyboard.press('Escape');
  await expect(page.locator('#btn-hangar-ship')).toBeFocused();
});

test('zero-score pilots can switch trial ships and reload without unlocking paint', async ({ page }) => {
  await page.goto('/?e2e');
  await page.locator('#btn-hangar').click();
  await expect(page.locator('.ship-btn.locked, .ship-btn .lock-tag')).toHaveCount(0);
  await expect(page.locator('.skin-btn.locked')).toHaveCount(3);
  await expect(page.locator('#unlock-hint')).toContainText('鎏金');
  const message = page.locator('#skin-desc');
  await page.locator('.skin-btn.locked').first().click();
  await expect(message).toContainText('未解锁');
  await page.locator('.skin-btn:not(.locked)').nth(1).click();
  await expect(message).toBeEmpty();
  await page.locator('.skin-btn.locked').first().click();
  await expect(message).toContainText('未解锁');
  for (const id of ['striker', 'interceptor', 'phantom']) {
    await page.locator(`.ship-btn[data-id="${id}"]`).click();
    await expect(page.locator('.ship-btn.active')).toHaveAttribute('data-id', id);
    await expect(message).toBeEmpty();
  }
  await page.reload();
  await page.locator('#btn-hangar').click();
  await expect(page.locator('.ship-btn.active')).toHaveAttribute('data-id', 'phantom');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('neonvoid.meta')).totalScore)).toBe(0);
});

test('tuning a recalled preset preserves its ship and updates the selected controls', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('neonvoid.meta', JSON.stringify({ totalScore: 9999999 })));
  await page.goto('/?e2e');
  await page.locator('#btn-hangar').click();
  const ship = page.locator('.ship-btn').nth(1);
  const skin = page.locator('.skin-btn').nth(1);
  await ship.click();
  await skin.click();
  const id = await ship.getAttribute('data-id');
  const color = await skin.getAttribute('data-id');
  const selections = () => page.locator('.ship-btn.active, .skin-btn.active').evaluateAll(els => els.map(el => el.dataset.id));
  expect.soft(await selections()).toEqual([id, color]);
  await page.locator('#lo-save').click();
  await page.locator('.ship-btn').first().click();
  await page.locator('.skin-btn').first().click();
  const recall = page.locator('.loadout-card-actions button').first();
  await recall.click();
  const hull = page.locator('#lo-hull');
  await hull.focus();
  await page.keyboard.press('ArrowRight');
  const config = () => page.evaluate(() => JSON.parse(localStorage.getItem('neonvoid.cfg')));
  expect(await config()).toMatchObject({ ship: id, skin: color, passive: { hull: 5 } });
  expect(await selections()).toEqual([id, color]);
  await page.reload();
  await page.locator('#btn-hangar').click();
  await expect(hull).toHaveValue('5');
  expect(await selections()).toEqual([id, color]);
  await recall.click();
  await expect(hull).toHaveValue('0');
});
const topics = ['neutral', 'smile', 'serious', 'battle'];
const viewports = [[375, 667], [390, 844], [844, 390], [740, 320], [667, 300], [900, 620], [320, 568], [585, 600]];

async function expectFits(page, selectors) {
  const issues = await page.evaluate(queries => {
    const failures = [];
    for (const query of queries) {
      const el = document.querySelector(query);
      const box = el.getBoundingClientRect();
      const dx = el.scrollWidth - el.clientWidth;
      const dy = el.scrollHeight - el.clientHeight;
      if (!box.width || !box.height || box.left < -1 || box.top < -1 ||
          box.right > innerWidth + 1 || box.bottom > innerHeight + 1 || dx > 1 || dy > 1) {
        failures.push({ query, size: [innerWidth, innerHeight], box: box.toJSON(), dx, dy });
      }
    }
    return failures;
  }, selectors);
  expect(issues).toEqual([]);
}

test('@smoke the crew share memories without changing the equipped preset', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/?e2e');
  const stored = () => page.evaluate(() => localStorage.getItem('neonvoid.settings'));
  const before = await stored();
  await page.locator('#btn-call-crew').click();
  await expect(page.locator('#crew-name')).toHaveText('星语');
  await expect(page.locator('#hangar-canvas')).toBeHidden();
  await page.locator('[data-mood="smile"]').click();
  await expect(page.locator('#crew-response')).toContainText('茶杯');
  await page.locator('[data-contact="salvage"]').click();
  await expect(page.locator('#crew-response')).toContainText('杯底');
  await page.keyboard.press('Escape');
  await expect(page.locator('#hangar-canvas')).toBeVisible();
  await expect(page.locator('#btn-hangar-ship')).toBeFocused();
  await page.locator('#btn-crew').click();
  await expect(page.locator('#crew-name')).toHaveText('星语');
  await page.locator('#btn-hangar-back').click();
  await page.locator('#btn-hangar').click();
  await expect(page.locator('#hangar-canvas')).toBeVisible();
  expect(await stored()).toBe(before);
  expect(await page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot().companionMode)).toBe('repair');
  expect(errors).toEqual([]);
});

test('all contacts and expressions resolve to distinct full portraits', async ({ page }) => {
  await page.goto('/?e2e');
  await page.locator('#btn-call-crew').click();
  const files = new Set();
  for (const person of portraitList) {
    await page.locator(`[data-contact="${person}"]`).click();
    for (const topic of topics) {
      await page.locator(`[data-mood="${topic}"]`).click();
      const url = await page.locator('#crew-portrait').evaluate(async img => {
        await img.decode();
        return { path: new URL(img.src).pathname, width: img.naturalWidth, height: img.naturalHeight };
      });
      expect(url.path).toContain(`${person}-${topic}`);
      expect([url.width, url.height]).toEqual([512, 512]);
      files.add(url.path);
    }
  }
  expect(files.size).toBe(16);
});

test('menu, portrait and topic controls fit after rotation', async ({ page }) => {
  await page.goto('/?e2e');
  await expect(page.locator('#btn-call-crew')).toBeVisible();
  await page.locator('#btn-call-crew img').evaluate(img => img.decode());
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    await expectFits(page, ['#menu', '#btn-call-crew', '#btn-hangar', '.launch-card', '.menu-footer']);
  }
  await page.locator('.theme-btn[data-theme="light"]').click();
  await page.locator('#btn-call-crew').click();
  await page.locator('[data-contact="navigator"]').click();
  await page.locator('[data-mood="smile"]').click();
  const active = page.locator('#crew-topics [aria-pressed="true"]');
  await active.hover();
  await expect(active).toHaveCSS('color', 'rgb(255, 255, 255)');
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    await expectFits(page, ['#hangar', '.hangar-nav', '#crew-room', '#crew-portrait', '#crew-contacts', '#crew-response', '#crew-topics']);
  }
});
