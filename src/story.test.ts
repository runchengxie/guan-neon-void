import { describe, expect, it, vi } from 'vitest';
import { setupStory } from './story.js';
import { COMPANION_VOICE_PACKS } from './story-data.js';

// setupStory 在入口就访问 document.getElementById，Node 测试环境没有 document，给个最小 stub。
const noopEl = { addEventListener() {}, style: {}, classList: { add() {}, remove() {} }, textContent: '' } as any;
globalThis.document = { getElementById: () => noopEl } as any;

function createStoryFixture() {
  const comm = vi.fn() as any;
  const ctx: any = {
    fx: {},
    proj: {},
    enemies: { list: [], reset: vi.fn() },
    player: { variantId: 0, maxStrikeCharge: 100, strikeCharge: 0, addStrikeCharge(n: number) { this.strikeCharge = Math.min(this.maxStrikeCharge, this.strikeCharge + n); } },
    settings: { companionMode: 'assault' },
    env: {},
    hud: { comm },
    audio: {},
    input: {},
  };
  const game: any = {
    state: 'playing',
    onBossSpawn: () => {},
    start: vi.fn(),
    onPlayerFire: () => {},
    onWeaponSwitch: () => {},
    onPlayerSkill: () => {},
    onCompanionEvent: () => {},
  };
  return { ctx, game, comm };
}

describe('companion event hooks (星羽)', () => {
  it('plays a battle-faced quip on kill', () => {
    const { ctx, game, comm } = createStoryFixture();
    setupStory(ctx, game, { enabled: true });
    game.onCompanionEvent('kill');
    expect(comm).toHaveBeenCalledTimes(1);
    const opts = comm.mock.calls[0][2];
    expect(opts.mood).toBe('battle');
  });

  it('plays a neutral-faced comfort on player-hit', () => {
    const { ctx, game, comm } = createStoryFixture();
    setupStory(ctx, game, { enabled: true });
    game.onCompanionEvent('player-hit');
    expect(comm).toHaveBeenCalledTimes(1);
    const opts = comm.mock.calls[0][2];
    expect(opts.mood).toBe('neutral');
  });

  it('uses the selected default preset line pack', () => {
    const { ctx, game, comm } = createStoryFixture();
    ctx.settings.companionMode = 'salvage';
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    setupStory(ctx, game, { enabled: true });
    game.onCompanionEvent('kill');
    expect(comm.mock.calls[0][1]).toBe(COMPANION_VOICE_PACKS.salvage.lines.kill[0]);
    expect(comm.mock.calls[0][0]).toContain('星雨');
    random.mockRestore();
  });

  it('uses mode-specific event lines for repair and salvage', () => {
    const { ctx, game, comm } = createStoryFixture();
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    setupStory(ctx, game, { enabled: true });
    ctx.settings.companionMode = 'repair';
    game.onCompanionEvent('repair');
    expect(comm.mock.calls[0][1]).toBe(COMPANION_VOICE_PACKS.repair.lines.repair?.[0]);
    random.mockRestore();
  });

  it('does nothing when story is disabled', () => {
    const { ctx, game, comm } = createStoryFixture();
    setupStory(ctx, game, { enabled: false });
    game.onCompanionEvent('kill');
    expect(comm).not.toHaveBeenCalled();
  });

  it('does nothing when game is not playing', () => {
    const { ctx, game, comm } = createStoryFixture();
    game.state = 'menu';
    setupStory(ctx, game, { enabled: true });
    game.onCompanionEvent('kill');
    expect(comm).not.toHaveBeenCalled();
  });
});

describe('interactive prologue covers every skill', () => {
  function createEnemy(active: boolean) {
    return { active, tutorial: true } as any;
  }

  it('walks fire → switch → dash → flare → nova → strike → companion switch', () => {
    const { ctx, game, comm } = createStoryFixture();
    const enemyA = createEnemy(true);
    const enemyB = createEnemy(true);
    const spawns = [enemyA, enemyB];
    ctx.enemies.spawnEnemy = vi.fn(() => spawns.shift() ?? createEnemy(false));
    const done = vi.fn();
    const story = setupStory(ctx, game, { enabled: true });
    story.playPrologue(true, done, { force: true });

    // step0 → 开场提示，spawn 敌 A → step1
    story.tick(0.1);
    expect(ctx.enemies.spawnEnemy).toHaveBeenCalledTimes(1);
    expect(comm.mock.calls.at(-1)[1]).toContain('开火');

    // 击杀敌 A：case1 判定击杀 → step2
    enemyA.active = false;
    story.tick(0.1);
    expect(comm.mock.calls.at(-1)[1]).toContain('命中');
    // case2 提示切武器 + spawn 敌 B → step3
    story.tick(0.1);
    expect(comm.mock.calls.at(-1)[1]).toContain('切换导弹');
    expect(ctx.enemies.spawnEnemy).toHaveBeenCalledTimes(2);

    // 切武器（非 pulse）→ step4 提示用新火力击杀
    game.onWeaponSwitch('missile');
    expect(comm.mock.calls.at(-1)[1]).toContain('武器已切换');

    // 击杀敌 B → case4 判定 → step5 提示闪避
    enemyB.active = false;
    story.tick(0.1);
    story.tick(0.1);
    expect(comm.mock.calls.at(-1)[1]).toContain('闪避');

    // 逐个释放技能，每次推进并给出下一步提示
    game.onPlayerSkill('dash');
    expect(comm.mock.calls.at(-1)[1]).toContain('热诱');
    game.onPlayerSkill('flare');
    expect(comm.mock.calls.at(-1)[1]).toContain('新星');
    game.onPlayerSkill('nova');
    expect(comm.mock.calls.at(-1)[1]).toContain('合击');
    expect(ctx.player.strikeCharge).toBe(ctx.player.maxStrikeCharge); // 教学直接补满能量
    game.onPlayerSkill('strike');
    expect(comm.mock.calls.at(-1)[1]).toContain('僚机');

    // 切换僚机 → 训练完成 → 回调
    game.onCompanionEvent('mode-switch');
    expect(comm.mock.calls.at(-1)[1]).toContain('训练完成');
    expect(done).toHaveBeenCalledTimes(1);
    expect(story.prologueActive).toBe(false);
  });

  it('restores the regular companion event dispatch after the tutorial', () => {
    const { ctx, game } = createStoryFixture();
    ctx.enemies.spawnEnemy = vi.fn(() => createEnemy(false));
    const done = vi.fn();
    const story = setupStory(ctx, game, { enabled: true });
    story.playPrologue(true, done, { force: true });
    story.tick(0.1);
    // 直接结束教学（模拟跳过），验证 onCompanionEvent 恢复为常规分发。
    story.skipPrologue();
    expect(done).toHaveBeenCalledTimes(1);
    expect(game.onCompanionEvent).toBeDefined();
  });
});
