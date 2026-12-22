import { expect, test } from './fixtures.js';

test.use({ pilotLocale: null });
test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, route => route.fulfill({ body: '' }));
});

async function ready(page, language) {
  const story = page.locator('#btn-start-story strong');
  await expect(story).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('html')).toHaveAttribute('lang', language);
  await expect(story).toHaveText(language === 'en-US' ? 'Story' : '剧情模式');
  await expect(page.locator('#btn-language')).toHaveText(language === 'en-US' ? '简体中文' : 'English');
}

async function switchTo(page, language) {
  const nav = page.waitForEvent('domcontentloaded');
  await page.locator('#btn-language').click();
  await nav;
  await ready(page, language);
}

test('@smoke language: a new pilot can switch twice and keep progress and controls', async ({ page }) => {
  await page.goto('/?e2e');
  await ready(page, 'en-US');
  const menu = await page.locator('#menu').innerText();
  expect(menu.replace('简体中文', '')).not.toMatch(/\p{Script=Han}/u);
  await page.locator('#mode-sel [data-mode="touch"]').click();
  await expect(page.locator('#missile-warn')).toContainText('Tap Flare');
  const state = await page.evaluate(() => {
    const meta = JSON.parse(localStorage.getItem('neonvoid.meta'));
    meta.totalScore = 72000;
    localStorage.setItem('neonvoid.meta', JSON.stringify(meta));
    localStorage.setItem('neonvoid.cfg', JSON.stringify({ ship: 'striker', skin: 0 }));
    return meta;
  });
  await switchTo(page, 'zh-CN');
  await page.reload();
  await ready(page, 'zh-CN');
  await expect(page.locator('#missile-warn')).toContainText('点热诱');
  expect(await page.evaluate(() => localStorage.getItem('neonvoid.locale'))).toBe('zh-CN');
  await switchTo(page, 'en-US');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('neonvoid.meta')))).toEqual(state);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('neonvoid.cfg')).ship)).toBe('striker');
  expect(await page.evaluate(() => localStorage.getItem('neonvoid.controls'))).toBe('touch');
  await page.locator('#btn-chapter-select').click();
  await expect(page.locator('.chapter-photo')).toHaveCount(6);
  expect(await page.locator('body').innerText()).not.toMatch(/\p{Script=Han}/u);
});

test('language: old saves keep Chinese and explicit links override the preference', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('neonvoid.meta', '{"totalScore":125}'));
  await page.goto('/?e2e');
  await ready(page, 'zh-CN');
  await page.goto('/?e2e&lang=unknown');
  await ready(page, 'en-US');
  await switchTo(page, 'zh-CN');
  expect(new URL(page.url()).searchParams.get('lang')).toBe('zh-CN');
  expect(new URL(page.url()).searchParams.has('e2e')).toBe(true);
});

test('language: a missing Chinese catalog falls back without losing the preference', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('neonvoid.locale', 'zh-CN'));
  const matcher = /\/zh-CN\/interface\.json(?:$|\?)/;
  await page.route(matcher, route => route.request().resourceType() === 'fetch'
    ? route.fulfill({ status: 404 }) : route.continue());
  await page.goto('/?e2e');
  await ready(page, 'en-US');
  expect(await page.evaluate(() => localStorage.getItem('neonvoid.locale'))).toBe('zh-CN');
  await page.unroute(matcher);
  await page.reload();
  await ready(page, 'zh-CN');
});

test('language: blocked storage still permits play and URL switching', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('Storage disabled', 'SecurityError'); },
  }));
  await page.goto('/?e2e');
  await ready(page, 'en-US');
  await switchTo(page, 'zh-CN');
  await page.locator('#btn-start').click();
  await expect(page.locator('#panel-tl')).toBeVisible();
  expect(errors).toEqual([]);
});

test('language: all five desktop skills clear the weapon bar during Story', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('neonvoid.prologueSeen', '1');
    localStorage.setItem('neonvoid.prologueSeen.presets', '1');
  });
  for (const lang of ['en-US', 'zh-CN']) {
    await page.goto('/?e2e&lang=' + lang);
    await ready(page, lang);
    await page.locator('#mode-sel [data-mode="desktop"]').click();
    await page.locator('#btn-start-story').click();
    await expect(page.locator('#skill-companion')).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1440, 1280, 1024, 1001, 960, 768]) {
      await page.setViewportSize({ width, height: 720 });
      const issues = await page.evaluate(() => {
        const problems = [];
        const rect = id => document.getElementById(id).getBoundingClientRect();
        const skills = rect('panel-br');
        const status = rect('panel-bc');
        if (!skills.width || skills.left < status.right + 1 || rect('radar').right >= status.left) {
          problems.push('panels');
        }
        for (const pane of document.querySelectorAll('.wpn,.skill')) {
          if (!pane.offsetWidth || pane.scrollWidth > pane.clientWidth + 1 || pane.scrollHeight > pane.clientHeight + 1) {
            problems.push(pane.id);
          }
        }
        return problems;
      });
      expect(issues, lang + ' ' + width).toEqual([]);
    }
  }
});

test('language: settings fit the panel and the jet slider keeps its value across languages', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/?e2e&lang=en-US');
  await ready(page, 'en-US');
  for (const language of ['en-US', 'zh-CN']) {
    await page.locator('#btn-settings').click();
    await page.evaluate(() => document.fonts.ready);
    for (const tab of ['input', 'display', 'companion', 'scene']) {
      await page.locator(`.settings-tab[data-tab="${tab}"]`).click();
      for (const [width, height] of [[320, 568], [667, 300], [375, 667]]) {
        await page.setViewportSize({ width, height });
        const issues = await page.locator('.settings-body').evaluate(panel => {
          const outer = panel.getBoundingClientRect();
          const errors = [];
          for (const field of panel.querySelectorAll('button,input,b,label')) {
            if (!field.offsetHeight) continue;
            const box = field.getBoundingClientRect();
            if (box.left < outer.left || box.right > outer.right || box.top < 0 || box.bottom > innerHeight
              || (field.tagName === 'BUTTON' && field.scrollWidth > field.clientWidth + 1)
              || (field.type === 'range' && box.width < 64)) errors.push(field.id || field.innerText);
          }
          return errors;
        });
        expect(issues, `${language} ${tab} ${width}x${height}`).toEqual([]);
      }
    }
    const jet = page.locator('#set-jet-int');
    await expect(jet).toHaveAttribute('type', 'range');
    if (language === 'en-US') {
      await jet.press('End');
      await jet.press('ArrowLeft');
    }
    await expect(jet).toHaveValue('0.95');
    await expect(page.locator('#set-jet-int-val')).toHaveText('95%');
    await page.locator('#btn-settings-back').click();
    if (language === 'en-US') await switchTo(page, 'zh-CN');
  }
});

test('language: translated menu actions fit short, narrow and desktop screens', async ({ page }) => {
  for (const lang of ['en-US', 'zh-CN']) {
    await page.goto('/?e2e&lang=' + lang);
    await ready(page, lang);
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of [[1280, 720], [320, 568], [375, 667], [390, 844], [844, 390], [740, 320], [667, 300]]) {
      await page.setViewportSize({ width, height });
      const errors = await page.evaluate(() => {
        const issues = [];
        const menu = document.getElementById('menu');
        const boxes = [];
        for (const b of menu.querySelectorAll('button,summary')) {
          if (!b.offsetWidth) continue;
          const r = b.getBoundingClientRect();
          const name = b.id || b.innerText;
          if (r.x < -0.5 || r.y < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5
            || b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1) issues.push(name);
          for (const [id, prev] of boxes) {
            if (Math.min(r.right, prev.right) > Math.max(r.left, prev.left) + 1 &&
              Math.min(r.bottom, prev.bottom) > Math.max(r.top, prev.top) + 1) issues.push([name, id]);
          }
          boxes.push([name, r]);
        }
        if (menu.scrollHeight > menu.clientHeight + 1 || document.body.scrollWidth > innerWidth + 1) issues.push('scroll');
        return issues;
      });
      expect(errors, lang + ' ' + width + 'x' + height).toEqual([]);
    }
  }
});
