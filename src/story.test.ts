import { describe, expect, it, vi } from 'vitest';
import { setupStory } from './story.js';
import { COMPANION_PRESET_VOICE_PACKS, COMPANION_VOICE_PACKS } from './story-data.js';

// setupStory 在入口就访问 document.getElementById，Node 测试环境没有 document，给个最小 stub。
const noopEl = { addEventListener() {}, style: {}, classList: { add() {}, remove() {} }, textContent: '' } as any;
globalThis.document = { getElementById: () => noopEl } as any;

function createStoryFixture() {
  const comm = vi.fn() as any;
  const ctx: any = {
    fx: {},
    proj: {},
    enemies: { list: [] },
    player: { variantId: 0 },
    settings: { companionMode: 'assault' },
    env: {},
    hud: { comm },
    audio: {},
    input: {},
  };
  const game: any = { state: 'playing', onBossSpawn: () => {} };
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

  it('uses the selected tactical incarnation line pack', () => {
    const { ctx, game, comm } = createStoryFixture();
    ctx.settings.companionMode = 'salvage';
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    setupStory(ctx, game, { enabled: true });
    game.onCompanionEvent('kill');
    expect(comm.mock.calls[0][1]).toBe(COMPANION_VOICE_PACKS.salvage.lines.kill[0]);
    expect(comm.mock.calls[0][0]).toContain('露可');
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

  it('uses the same-AI preset identity only when the experiment is enabled', () => {
    const { ctx, game, comm } = createStoryFixture();
    ctx.runtime = { companionIdentity: 'presets' };
    ctx.settings.companionMode = 'repair';
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    setupStory(ctx, game, { enabled: true });
    game.onCompanionEvent('repair');
    expect(comm.mock.calls[0][0]).toContain('XINGYU');
    expect(comm.mock.calls[0][0]).toContain('星语');
    expect(comm.mock.calls[0][1]).toBe(COMPANION_PRESET_VOICE_PACKS.repair.lines.repair?.[0]);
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
