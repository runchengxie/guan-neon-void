import { expect, test } from './fixtures.js';

// Guard against dropping startWave as the chapter selection passes through game.start.
test.describe.configure({ timeout: 60_000 });

test.use({
  viewport: { width: 1280, height: 720 },
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('neonvoid.prologueSeen', '1');
    localStorage.setItem('neonvoid.prologueSeen.presets', '1');
  });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => {
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
});

test('@smoke chapter select starts at the chosen chapter wave', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto('/?e2e');
  await page.locator('#btn-chapter-select').click();
  await page.locator('#chapter-grid').waitFor({ state: 'visible', timeout: 10_000 });

  // Chapter two starts synchronously. Its recap plays over combat, so there is
  // no skip dialog to wait for. Read the wave before the 2.2 s countdown runs.
  const chapterTwo = page.locator('.chapter-go').nth(1);
  await expect(chapterTwo).toBeVisible();
  await chapterTwo.evaluate(button => {
    button.addEventListener('click', () => {
      globalThis.__NEON_VOID_TEST__.chapterStart = globalThis.__NEON_VOID_TEST__.snapshot();
    }, { once: true });
  });
  await chapterTwo.click();
  const start = await page.evaluate(() => globalThis.__NEON_VOID_TEST__.chapterStart);
  expect(start).toMatchObject({ state: 'playing', enemyWave: 5, visualChapter: 1 });
  await expect.poll(() => page.evaluate(
    () => globalThis.__NEON_VOID_TEST__.snapshot().visualChapter,
  )).toBe(1);

  expect(errors).toEqual([]);
});

test('the six routes show the right notes and fit short and tall screens', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('neonvoid.routeNote.ch1', '1');
    localStorage.setItem('neonvoid.routeNote.ch6', '1');
    localStorage.setItem('neonvoid.routeNote.ch2', 'invalid');
  });
  await page.goto('/?e2e');
  await page.locator('#btn-chapter-select').click();
  await expect(page.locator('#chapter-count')).toHaveText('航标留言 2/6');
  await expect(page.locator('.chapter-total')).toContainText('每章前两波清场后，穿过双环收留言');
  const cards = page.locator('.chapter-card');
  await expect(cards).toHaveCount(6);
  await expect(cards.first()).toContainText('星羽');
  await expect(cards.nth(1)).toContainText('第二圈更靠右');
  await expect(cards.last()).toContainText('冰箱');
  const images = await page.locator('.chapter-photo').evaluateAll(nodes => Promise.all(
    nodes.map(async photo => { await photo.decode(); return [photo.naturalWidth, photo.naturalHeight]; }),
  ));
  expect(images).toEqual(Array(6).fill([680, 225]));
  for (const [width, height] of [[375, 667], [390, 844], [844, 390], [740, 320], [667, 300]]) {
    await page.setViewportSize({ width, height });
    const layout = await page.evaluate(() => {
      const grid = document.getElementById('chapter-grid');
      grid.scrollTop = 0;
      const first = document.querySelector('.chapter-go').getBoundingClientRect();
      const footer = document.querySelector('.chapter-select-foot').getBoundingClientRect();
      const instructions = document.querySelector('.chapter-total').getBoundingClientRect();
      const replay = document.getElementById('btn-replay-prologue').getBoundingClientRect();
      return {
        instructions: instructions.left >= 0 && instructions.right <= replay.left && instructions.bottom <= footer.bottom,
        width: grid.scrollWidth <= grid.clientWidth && document.body.scrollWidth <= window.innerWidth,
        firstButton: first.bottom <= grid.getBoundingClientRect().bottom + 1,
        footer: footer.bottom <= window.innerHeight + 1 && grid.getBoundingClientRect().bottom <= footer.top,
      };
    });
    expect(layout, `${width} by ${height}`).toEqual({ instructions: true, width: true, firstButton: true, footer: true });
  }
  await page.locator('#btn-chapter-back').click();
  await page.locator('.theme-btn[data-theme=light]').click();
  await page.locator('#btn-chapter-select').click();
  await page.getByRole('button', { name: /进入第六章/ }).click();
  await expect.poll(() => page.evaluate(() => globalThis.__NEON_VOID_TEST__.snapshot().visualChapter)).toBe(5);
  await expect(page.locator('.flight-beacon:visible')).toHaveCount(0);
});
