import { describe, expect, it, vi } from 'vitest';
import { setupStory } from './story.js';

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
    env: {},
    hud: { comm },
    audio: {},
    input: {},
  };
  const game: any = { state: 'playing', onBossSpawn: () => {} };
  return { ctx, game, comm };
}

describe('wingman event hooks (赤羽)', () => {
  it('plays a battle-faced quip on kill', () => {
    const { ctx, game, comm } = createStoryFixture();
    setupStory(ctx, game, { enabled: true });
    game.onWingmanEvent('kill');
    expect(comm).toHaveBeenCalledTimes(1);
    const opts = comm.mock.calls[0][2];
    expect(opts.mood).toBe('battle');
  });

  it('plays a neutral-faced comfort on player-hit', () => {
    const { ctx, game, comm } = createStoryFixture();
    setupStory(ctx, game, { enabled: true });
    game.onWingmanEvent('player-hit');
    expect(comm).toHaveBeenCalledTimes(1);
    const opts = comm.mock.calls[0][2];
    expect(opts.mood).toBe('neutral');
  });

  it('does nothing when story is disabled', () => {
    const { ctx, game, comm } = createStoryFixture();
    setupStory(ctx, game, { enabled: false });
    game.onWingmanEvent('kill');
    expect(comm).not.toHaveBeenCalled();
  });

  it('does nothing when game is not playing', () => {
    const { ctx, game, comm } = createStoryFixture();
    game.state = 'menu';
    setupStory(ctx, game, { enabled: true });
    game.onWingmanEvent('kill');
    expect(comm).not.toHaveBeenCalled();
  });
});
