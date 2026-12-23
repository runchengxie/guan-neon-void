import { expect, test } from './fixtures.js';
import sharp from 'sharp';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 667, height: 300 } });

const sizes = [[667, 300], [740, 320], [844, 390], [375, 667], [390, 844]];

test('radio shows a signal until the navigator portrait loads', async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.fulfill({ status: 200, body: '' }));
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/navigator-serious.webp', async route => {
    await pending;
    await route.continue();
  });
  await page.goto('/?e2e');
  // The lesson uses the chapter six recap portrait without the timed wave change.
  await page.locator('#btn-rewatch').click();
  const avatar = page.locator('#comm-avatar');
  await expect(avatar).toHaveCSS('background-image', /navigator-serious/);
  await expect(page.locator('#comm')).toHaveCSS('opacity', '1');
  // Compare the inner square, excluding the border and rounded corners.
  async function pixels() {
    const clip = await avatar.boundingBox();
    expect(clip).not.toBeNull();
    return sharp(await page.screenshot({ clip })).resize(40, 40)
      .extract({ left: 5, top: 5, width: 30, height: 30 }).removeAlpha().raw().toBuffer();
  }
  const before = await pixels();
  const loaded = page.waitForResponse(response => response.url().endsWith('/navigator-serious.webp') && response.ok());
  release();
  await loaded;
  expect(Math.max(...before) - Math.min(...before)).toBeGreaterThan(150);
  await expect.poll(async () => {
    const after = await pixels();
    return after.filter((value, i) => Math.abs(value - before[i]) > 10).length / after.length;
  }).toBeGreaterThan(0.4);
  await expect(avatar).toHaveCSS('background-image', /navigator-serious/);
});

function checkRadio() {
  const rect = id => document.getElementById(id).getBoundingClientRect();
  const box = rect('comm');
  const errors = [];
  const skip = rect('btn-skip-prologue');
  const overlaps = (a, b) => a.width && b.width && a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
  if (overlaps(skip, box)) errors.push('skip overlaps radio');
  for (const id of ['touch-stick', 'touch-buttons', 'touch-pause', 'weapons', 'panel-bc', 'panel-tl', 'radar']) {
    const other = rect(id);
    if (overlaps(box, other)) errors.push(id);
    if (overlaps(skip, other)) errors.push('skip overlaps ' + id);
  }
  const dx = Math.max(0, box.left - innerWidth / 2, innerWidth / 2 - box.right);
  const dy = Math.max(0, box.top - innerHeight / 2, innerHeight / 2 - box.bottom);
  if (Math.hypot(dx, dy) < Math.min(90, innerWidth * 0.19)) errors.push('aim');
  if (!box.width || box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) errors.push('viewport');
  if (rect('comm-avatar').width < 42) errors.push('portrait');
  for (const id of ['comm', 'comm-name', 'comm-text']) {
    const el = document.getElementById(id);
    if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) errors.push(id);
  }
  return errors;
}

for (const touchHand of ['left', 'right']) {
  test(`Story and flight lesson radio leave room for ${touchHand}-hand controls`, async ({ page }) => {
    await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.fulfill({ status: 200, body: '' }));
    await page.addInitScript(hand => {
      localStorage.setItem('neonvoid.settings', JSON.stringify({ touchHand: hand, touchButtonScale: 1.15, alwaysFire: true, quality: 'low' }));
    }, touchHand);
    for (const lesson of [false, true]) {
      await page.goto('/?e2e');
      await page.locator('#mode-sel .mode-btn[data-mode="touch"]').click();
      if (lesson) await page.locator('.theme-btn[data-theme="light"]').click();
      await page.locator(lesson ? '#btn-rewatch' : '#btn-start-story').click();
      await expect(page.locator('#comm-text')).toContainText(lesson ? '自动开火' : '第一盏航标');
      await expect(page.locator('body')).toHaveAttribute('data-touch-hand', touchHand);
      if (lesson) {
        // Check again once continuous fire has had time to issue a first-shot event.
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await expect(page.locator('#comm-text')).toContainText('自动开火');
      }
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        expect.soft(await page.evaluate(checkRadio), `${width}×${height} lesson=${lesson}`).toEqual([]);
      }
    }
  });
}
