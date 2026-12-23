import { expect, test } from './fixtures.js';

test.describe.configure({ timeout: 90_000 });

async function snapshot(page) {
  return page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot());
}

async function records(page) {
  return page.evaluate(() => Object.fromEntries(Object.entries(localStorage)
    .filter(([key]) => key.startsWith('neonvoid.') && !key.startsWith('neonvoid.settings'))));
}

test('a chapter defeat remembers the flight and restarts at the checkpoint', async ({ page }) => {
  await page.goto('/?e2e');
  await page.locator('#btn-chapter-select').click();
  await expect(page.locator('.practice-go')).toHaveCount(0);
  await page.locator('.chapter-go').nth(1).click();
  await page.waitForFunction(() => globalThis.__NEON_VOID_TEST__.snapshot().enemyWave === 6);
  await page.evaluate(() => globalThis.__NEON_VOID_TEST__.missileHit());
  await page.waitForFunction(() => globalThis.__NEON_VOID_TEST__.snapshot().state === 'story');
  await page.locator('#story-continue').click();
  await expect(page.locator('#go-recap')).toContainText('导弹命中');
  expect(await records(page)).toMatchObject({
    'neonvoid.checkpoint': 'ch2',
    'neonvoid.lastStoryLoss': '6',
  });
  for (const [width, height] of [[375, 667], [390, 844], [844, 390], [740, 320], [667, 300]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('#btn-checkpoint')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#go-recap')).toBeInViewport({ ratio: 1 });
    expect(await page.locator('#gameover').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await page.locator('#btn-checkpoint').click();
  expect(await snapshot(page)).toMatchObject({ state: 'playing', startWave: 6, visualChapter: 1, practice: false });
  await page.reload();
  await page.locator('#btn-chapter-select').click();
  await page.locator('.chapter-card.checkpoint .chapter-go').click();
  expect(await snapshot(page)).toMatchObject({ state: 'playing', startWave: 6, visualChapter: 1, practice: false });
});

test('boss practice keeps the same boss on retry and never submits or changes progress', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('neonvoid.encounter.ch1', '1');
    localStorage.setItem('neonvoid.encounter.ch2', 'false');
    localStorage.setItem('neonvoid.checkpoint', 'ch4');
    localStorage.setItem('neonvoid.lastStoryLoss', '18');
    localStorage.setItem('neonvoid.hi', '10');
  });
  await page.goto('/?e2e&lang=en-US');
  await page.locator('#btn-chapter-select').click();
  await expect(page.locator('.practice-go')).toHaveCount(1);
  const before = await records(page);
  await page.locator('.practice-go').click();
  await page.waitForFunction(() => globalThis.__NEON_VOID_TEST__.snapshot().enemyWave === 5);
  await expect(page.locator('#desk-ai')).toBeHidden();
  await page.keyboard.press('KeyV');
  await expect(page.locator('#hud')).toHaveAttribute('data-cockpit', /^\d+$/);
  await page.evaluate(() => globalThis.__NEON_VOID_TEST__.missileHit());
  await page.waitForFunction(() => globalThis.__NEON_VOID_TEST__.snapshot().state === 'gameover');
  await expect(page.locator('#hud')).not.toHaveAttribute('data-cockpit');
  await expect(page.locator('#go-recap')).toContainText('Missile hit');
  await expect(page.locator('#go-upload-box')).toBeHidden();
  await expect(page.locator('#btn-checkpoint')).toBeHidden();
  expect(await records(page)).toEqual(before);
  await page.locator('#btn-retry').click();
  expect(await snapshot(page)).toMatchObject({ state: 'playing', practice: true, startWave: 5 });
  await page.waitForFunction(() => globalThis.__NEON_VOID_TEST__.snapshot().enemyWave === 5);
  await page.evaluate(() => globalThis.__NEON_VOID_TEST__.finishPracticeBoss());
  await expect(page.locator('#vo-title')).toHaveText('Practice cleared');
  expect(Number(await page.locator('#vo-score').textContent())).toBeGreaterThan(10);
  await expect(page.locator('#vo-hi')).toBeHidden();
  await expect(page.locator('#vo-upload-box')).toBeHidden();
  expect(await records(page)).toEqual(before);
  await page.locator('#vo-menu').click();
  await page.locator('#btn-start').click();
  expect(await snapshot(page)).toMatchObject({ state: 'playing', practice: false, startWave: 1 });
  await page.evaluate(() => globalThis.__NEON_VOID_TEST__.forceGameOver());
  await page.waitForFunction(() => globalThis.__NEON_VOID_TEST__.snapshot().state === 'gameover');
  await expect(page.locator('#go-flavor')).toContainText('Daily target');
  await expect(page.locator('#go-title')).toHaveText('Ship lost');
});
