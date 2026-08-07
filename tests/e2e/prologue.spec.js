import { expect, test } from '@playwright/test';

// 回归守护：互动序章教学必须能从头走到「训练完成」。之前只验证了前半段
// （教学停住、僚机不代打、教学敌机不冲玩家），没覆盖击杀→切武器→击杀→
// 完结这条完整路径，因为合成鼠标在 pointer lock 下瞄准精度不足以击落
// scout。这里用 e2e 的 driveAimAndFire 钩子（精确瞄准，等同 autotest 的
// autoPilot），把整个教学流程打到底，并断言结束回调（回主菜单）。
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

test('interactive prologue runs to completion: kill, switch weapon, kill, finish', async ({ page }) => {
  test.setTimeout(60_000);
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

  // 第一段：开火把首架 scout 打下来。高频驱动精确瞄准+开火。
  await page.evaluate(() => {
    globalThis.__NEON_VOID_TEST__.driveInterval = setInterval(() => {
      globalThis.__NEON_VOID_TEST__.driveAimAndFire();
    }, 33);
  });
  await page.waitForFunction(
    () => {
      const snap = globalThis.__NEON_VOID_TEST__?.snapshot();
      return snap.prologueActive === true && snap.enemyWave === 0;
    },
    null,
    { timeout: 20_000 },
  );
  const afterKillA = await snapshot(page);
  expect(afterKillA.weapon).toBe('pulse');
  expect(afterKillA.enemyWave).toBe(0);

  // 教学切到第二段：等 comm 出现「再来一架」后的第二架敌机。
  await page.waitForFunction(() => {
    const snap = globalThis.__NEON_VOID_TEST__?.snapshot();
    return snap.prologueActive === true;
  }, null, { timeout: 10_000 });

  // 切武器到导弹/激光（KeyE 前进一个档位，pulse→missile）。
  await page.keyboard.press('KeyE');
  await page.waitForFunction(
    () => {
      const snap = globalThis.__NEON_VOID_TEST__?.snapshot();
      return snap.weapon === 'missile';
    },
    null,
    { timeout: 10_000 },
  );
  const afterSwitch = await snapshot(page);
  expect(afterSwitch.weapon).toBe('missile');

  // 击杀第二架 scout → 「训练完成」→ prologueActive 回 false → 回主菜单。
  await page.waitForFunction(
    () => globalThis.__NEON_VOID_TEST__?.snapshot().prologueActive === false,
    null,
    { timeout: 20_000 },
  );
  const finished = await snapshot(page);
  expect(finished.prologueActive).toBe(false);
  expect(finished.state).toBe('menu');

  // 敌机已清场，回到菜单后不能再有教学残留。
  await page.evaluate(() => clearInterval(globalThis.__NEON_VOID_TEST__.driveInterval));
  expect(errors).toEqual([]);
});
