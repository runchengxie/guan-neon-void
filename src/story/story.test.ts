import { Scene, Texture } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Companion } from '../companions/companion.js';
import { t } from '../i18n.js';
import { BOSS_KINDS } from '../models/ships.js';
import { CHAPTERS } from './chapters.js';
import { setupStory } from './story.js';
import { BOSS_TAUNTS, CHAPTER_COMMS, COMPANION_VOICE_PACKS, ENDING } from './story-data.js';
import { hasVisitedLilyBay } from './story-progress.js';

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

it.each(['assault', 'repair', 'salvage'])('uses the %s voice for retries and low-hull kills', mode => {
  const { ctx, game, comm } = createStoryFixture();
  game.storage = { getItem: () => '6', setItem: vi.fn() };
  ctx.enemies.wave = 6;
  ctx.settings.companionMode = mode;
  const story = setupStory(ctx, game, { enabled: true });
  story.beginFlight();
  story.tick(0.1);
  story.tick(5.1);
  expect(comm.mock.calls.at(-1)[1]).toBe(t(`radio.recall.retry.${mode}`));
  ctx.player.hp = 15;
  ctx.player.maxHp = 100;
  game.combo = 4;
  game.onCompanionEvent('kill');
  story.tick(12.1);
  expect(comm.mock.calls.at(-1)[1]).toBe(t(`radio.recall.clutch.${mode}`));
  game.practice = true;
  story.finishFlight();
  expect(game.storage.setItem).not.toHaveBeenCalled();
});

// The real wingmate only needs a canvas to generate its glow texture.
vi.mock('../core/utils.js', async importOriginal => ({
  ...await importOriginal<typeof import('../core/utils.js')>(),
  makeGlowTexture: () => new Texture(),
}));

function attachWingmate({ ctx, game }: ReturnType<typeof createStoryFixture>, story: ReturnType<typeof setupStory>) {
  ctx.scene = new Scene();
  ctx.game = game;
  ctx.story = story;
  ctx.hud.toast = vi.fn();
  ctx.player.setShieldBoost = vi.fn();
  return new Companion(ctx);
}

it('keeps the rabbit beacon on the dorsal fin and the final coordinate with the horse', () => {
  expect(BOSS_KINDS[3].intro).toContain('背鳍');
  expect(BOSS_TAUNTS[3].some(line => line.includes('背鳍'))).toBe(true);
  const final = CHAPTERS.find(chapter => chapter.isFinal)!;
  expect(final.blurb).toContain('还差最后一枚坐标');
  expect(BOSS_KINDS[final.bossKind].intro).toContain('最后一枚坐标');
});

describe('Lily Bay return visit', () => {
  afterEach(() => vi.unstubAllGlobals());

  function visit(enabled = true, data = new Map<string, string>()) {
    const { ctx, game, comm } = createStoryFixture();
    const clicks = new Map<string, () => void>();
    const elements = new Map<string, typeof noopEl>();
    vi.stubGlobal('document', {
      getElementById(id: string) {
        if (!elements.has(id)) elements.set(id, {
          ...noopEl,
          addEventListener: (event: string, cb: () => void) => {
            if (event === 'click') clicks.set(id, cb);
          },
        });
        return elements.get(id);
      },
    });
    vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {}, setTimeout: vi.fn() });
    ctx.hud.showScreen = vi.fn();
    game.shouldLockPointer = () => false;
    game.finishVictory = vi.fn();
    game.win = vi.fn();
    game.storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    };
    const story = setupStory(ctx, game, { enabled });
    story.setFinalChapter(enabled);
    const wave = (n: number) => {
      ctx.enemies.wave = n;
      story.tick(0.1);
    };
    return { game, ctx, story, comm, data, clicks, elements, wave };
  }

  it.each(['continue', 'skip'])('remembers the final battle only after %s closes the ending', action => {
    const { game, ctx, story, data, clicks, elements, wave, comm } = visit();
    wave(1);
    expect(comm.mock.calls[0][1]).toBe(CHAPTER_COMMS[1].text);
    game.onBossDefeated(0);
    expect(data.size).toBe(0);
    game.onBossDefeated(BOSS_KINDS.length - 1);
    if (action === 'continue') {
      for (const _beat of ENDING.beats) clicks.get('story-continue')!();
    }
    expect(data.size).toBe(0);
    clicks.get(`story-${action}`)!();
    expect(game.finishVictory).toHaveBeenCalledOnce();
    expect(hasVisitedLilyBay(game.storage)).toBe(true);
    expect(data.size).toBe(1);
    game.state = 'playing';
    wave(0);
    wave(1);
    expect(comm.mock.calls.at(-1)[1]).toContain('靠窗');
    ctx.settings.companionMode = 'salvage';
    wave(4);
    expect(comm.mock.calls.at(-1)[0]).toContain('星雨');
    wave(5);
    story.playBossIntro(0);
    expect(elements.get('story-text').textContent).toContain('靠窗');
  });

  it.each([0, 1, 2, 3, 4, 5])('uses the battle portrait for boss %i taunts', kind => {
    const { ctx, story, clicks, comm } = visit();
    ctx.enemies.list = [{ active: true, isBoss: true }];
    story.playBossIntro(kind);
    clicks.get('story-continue')!();
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.8);
    try {
      story.tick(13);
    } finally {
      random.mockRestore();
    }
    const [name, line, options] = comm.mock.calls.at(-1);
    expect(name).toBe(BOSS_KINDS[kind].persona);
    expect(BOSS_TAUNTS[kind]).toContain(line);
    expect(options.mood).toBe('battle');
    expect(options.portrait.battle).toBe(BOSS_KINDS[kind].portrait.battle);
  });

  it('does not unlock the visit through solo play, a preview or autopilot', () => {
    const { game, story, data, clicks } = visit(false);
    game.onBossDefeated(BOSS_KINDS.length - 1);
    expect(game.win).toHaveBeenCalledOnce();
    story.enabled = true;
    story.playEnding();
    clicks.get('story-skip')!();
    game.state = 'playing';
    game.autoTest = true;
    story.setFinalChapter(true);
    game.onBossDefeated(BOSS_KINDS.length - 1);
    clicks.get('story-skip')!();
    expect(data.size).toBe(0);
  });

  it('uses the current preset after a reload and preserves later chapter dialogue', () => {
    const first = visit();
    first.game.onBossDefeated(BOSS_KINDS.length - 1);
    first.clicks.get('story-skip')!();
    const { ctx, wave, comm } = visit(true, first.data);
    ctx.settings.companionMode = 'repair';
    wave(1);
    expect(comm.mock.calls[0][0]).toContain('星语');
    expect(comm.mock.calls[0][1]).toContain('维修台');
    wave(6);
    expect(comm.mock.calls[1][1]).toBe(CHAPTER_COMMS[6].byMode?.repair);
    const solo = visit(false, first.data);
    solo.wave(1);
    expect(solo.comm).not.toHaveBeenCalled();
  });

  it('finishes victory when storage is unavailable and ignores malformed flags', () => {
    expect(hasVisitedLilyBay({ getItem: () => 'false' })).toBe(false);
    expect(hasVisitedLilyBay({ getItem() { throw new Error('denied'); } })).toBe(false);
    const { game, clicks } = visit();
    game.storage.setItem = () => { throw new Error('quota'); };
    game.onBossDefeated(BOSS_KINDS.length - 1);
    clicks.get('story-skip')!();
    expect(game.finishVictory).toHaveBeenCalledOnce();
    expect(hasVisitedLilyBay(game.storage)).toBe(false);
  });
});

describe('companion event hooks (星羽)', () => {
  it('announces a preset once and leaves the next combat call available', () => {
    const { ctx, game, comm } = createStoryFixture();
    const story = setupStory(ctx, game, { enabled: true });
    const wing = attachWingmate({ ctx, game, comm }, story);
    ctx.settings.companionMode = 'repair';
    wing.setMode('repair', { announce: true });
    expect(comm).toHaveBeenCalledTimes(1);
    const pack = COMPANION_VOICE_PACKS.repair.lines;
    expect(pack.modeSwitch).toContain(comm.mock.calls[0][1]);
    game.onCompanionEvent('player-hit');
    expect(comm).toHaveBeenCalledTimes(2);
    expect(pack.playerHit).toContain(comm.mock.calls[1][1]);
    game.onCompanionEvent('kill');
    expect(comm).toHaveBeenCalledTimes(2);
  });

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

  it('keeps touch guidance through automatic shots and explains manual missile fire', () => {
    const { ctx, game, comm } = createStoryFixture();
    const enemy = createEnemy(true);
    const second = createEnemy(true);
    ctx.enemies.spawnEnemy = vi.fn().mockReturnValueOnce(enemy).mockReturnValueOnce(second);
    let touch = false;
    const story = setupStory(ctx, game, { enabled: true, getControlMode: () => touch ? 'touch' : 'desktop' });
    touch = true;
    story.playPrologue(true, undefined, { force: true });
    story.tick(0.01);
    expect(comm.mock.calls.at(-1)[1]).toContain('自动开火');
    game.onPlayerFire();
    game.onPlayerFire();
    enemy.active = false;
    story.tick(1);
    expect(comm).toHaveBeenCalledTimes(1);
    story.tick(2);
    story.tick(0.01);
    expect(comm.mock.calls.at(-1)[1]).toContain('轻触');
    game.onWeaponSwitch('missile');
    expect(comm.mock.calls.at(-1)[1]).toContain('长按导弹');
    second.active = false;
    story.tick(0.1);
    game.onPlayerSkill('dash');
    game.onPlayerSkill('flare');
    game.onPlayerSkill('nova');
    expect(comm.mock.calls.at(-1)[1]).toContain('点合击');
    expect(comm.mock.calls.at(-1)[1]).toContain('冲击波');
  });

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

    // One call combines the hit confirmation with the switch prompt.
    enemyA.active = false;
    story.tick(0.1);
    expect(comm.mock.calls.at(-1)[1]).toContain('命中');
    expect(comm.mock.calls.at(-1)[1]).toContain('切换导弹');
    story.tick(0.1);
    expect(comm).toHaveBeenCalledTimes(2);
    expect(comm.mock.calls.at(-1)[1]).toContain('切换导弹');
    expect(ctx.enemies.spawnEnemy).toHaveBeenCalledTimes(2);

    // 切武器（非 pulse）→ step4 提示用新火力击杀
    game.onWeaponSwitch('missile');
    expect(comm.mock.calls.at(-1)[1]).toContain('武器已切换');

    // The second hit leads directly to the dash prompt.
    enemyB.active = false;
    story.tick(0.1);
    expect(comm.mock.calls.at(-1)[1]).toContain('闪避');
    story.tick(0.1);
    expect(comm).toHaveBeenCalledTimes(4);
    expect(comm.mock.calls.at(-1)[1]).toContain('闪避');

    // 逐个释放技能，每次推进并给出下一步提示
    game.onPlayerSkill('dash');
    expect(comm.mock.calls.at(-1)[1]).toContain('热诱');
    game.onPlayerSkill('flare');
    expect(comm.mock.calls.at(-1)[1]).toContain('新星');
    game.onPlayerSkill('nova');
    expect(comm.mock.calls.at(-1)[1]).toContain('合击');
    expect(comm.mock.calls.at(-1)[1]).toContain('按 Q');
    expect(comm.mock.calls.at(-1)[1]).toContain('冲击波');
    expect(comm.mock.calls.at(-1)[1]).toContain('附近的强袭僚机');
    expect(ctx.player.strikeCharge).toBe(ctx.player.maxStrikeCharge); // 教学直接补满能量
    game.onPlayerSkill('strike');
    expect(comm.mock.calls.at(-1)[1]).toContain('僚机');

    // 切换僚机 → 训练完成 → 回调
    const wing = attachWingmate({ ctx, game, comm }, story);
    comm.mockClear();
    wing.setMode('repair', { announce: true });
    expect(comm).toHaveBeenCalledTimes(1);
    expect(comm.mock.calls.at(-1)[1]).toContain('训练完成');
    expect(done).toHaveBeenCalledTimes(1);
    expect(story.prologueActive).toBe(false);
    story.playPrologue(true, done);
    expect(done).toHaveBeenCalledTimes(2);
    expect(story.prologueActive).toBe(false);
  });

  it('remembers a skipped lesson without storage and still permits an explicit replay', () => {
    const { ctx, game } = createStoryFixture();
    game.storage = {
      getItem() { throw new Error('blocked'); },
      setItem() { throw new Error('blocked'); },
    };
    const story = setupStory(ctx, game, { enabled: true });
    const start = vi.fn();
    story.playPrologue(true, start);
    expect(story.prologueActive).toBe(true);
    story.skipPrologue();
    story.playPrologue(true, start);
    expect(start).toHaveBeenCalledTimes(2);
    story.playPrologue(true, start, { force: true });
    expect(story.prologueActive).toBe(true);
    story.cancelPrologue();
    expect(story.prologueActive).toBe(false);
    expect(start).toHaveBeenCalledTimes(2);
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
