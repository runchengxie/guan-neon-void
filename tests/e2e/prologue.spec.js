import { expect, test } from './fixtures.js';

// 回归守护：互动序章教学必须能从头走到「训练完成」。覆盖完整技能链：
// 射击 → 切武器 → 闪避 → 热诱 → 新星 → 合击 → 切换僚机。
// 合成鼠标在 pointer lock 下瞄准精度不足以击落 scout，这里用 e2e 的
// driveAimAndFire 钩子（精确瞄准，等同 autotest 的 autoPilot）击杀教学敌机。
test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem('neonvoid.prologueSeen');
    localStorage.removeItem('neonvoid.prologueSeen.presets');
  });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => {
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
});

async function snapshot(page) {
  return page.evaluate(() => globalThis.__NEON_VOID_TEST__?.snapshot());
}

test('interactive prologue runs every skill: fire, switch, dash, flare, nova, strike, companion', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto('/?e2e');

  // 重看序章按钮走 force:true 路径，e2e 下也能进入互动教学。
  await page.locator('#btn-rewatch').click();
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().prologueActive === true,
    null,
    { timeout: 10_000 },
  );

  const hint = page.locator('#comm-text');
  await expect(hint).toContainText('鼠标左键');
  // An early flare must not skip the two target exercises.
  await page.keyboard.press('KeyC');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(hint).toContainText('鼠标左键');

  // 第一段：开火把首架 scout 打下来。高频驱动精确瞄准+开火。
  await page.evaluate(() => {
    // Repeating a stale camera error between frames oversteers on slow renderers.
    const pilot = globalThis.__NEON_VOID_TEST__;
    function aim() {
      pilot.driveAimAndFire();
      pilot.driveFrame = requestAnimationFrame(aim);
    }
    aim();
  });

  // 击杀敌 A → 切武器提示出现。
  await expect(hint).toContainText('按 2 或 E', { timeout: 20_000 });
  await page.keyboard.press('KeyE'); // pulse → missile
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().weapon === 'missile',
    null,
    { timeout: 10_000 },
  );

  // Wait for the actual instruction, not a fixed delay after the previous input.
  for (const [prompt, key] of [
    ['SPACE', 'Space'], ['按 C', 'KeyC'], ['按 R', 'KeyR'], ['按 Q', 'KeyQ'], ['按 F', 'KeyF'],
  ]) {
    await expect(hint).toContainText(prompt, { timeout: 20_000 });
    await page.keyboard.press(key);
  }
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().prologueActive === false,
    null,
    { timeout: 20_000 },
  );
  const finished = await snapshot(page);
  expect(finished.prologueActive).toBe(false);
  expect(finished.state).toBe('menu');

  // 敌机已清场，回到菜单后不能再有教学残留。
  await page.evaluate(() => cancelAnimationFrame(globalThis.__NEON_VOID_TEST__.driveFrame));
  expect(errors).toEqual([]);
});
