
import { describe, expect, it, vi } from 'vitest';
import { GameSession } from './game-session.js';

function createFixture() {
  const calls: any[] = [];
  const method = (name: any) => vi.fn((...args) => calls.push([name, ...args]));
  const storage = {
    values: new Map([['neonvoid.hi', '250']]),
    getItem(key: any) { return this.values.get(key) ?? null; },
    setItem(key: any, value: any) { this.values.set(key, value); },
  };
  const ctx = {
    fx: { reset: method('fx.reset') },
    proj: { reset: method('proj.reset') },
    enemies: { reset: method('enemies.reset'), startWaves: method('enemies.startWaves'), wave: 4 },
    player: { reset: method('player.reset'), onKill: method('player.onKill') },
    env: { reset: method('env.reset') },
    hud: {
      setWave: method('hud.setWave'),
      hideBoss: method('hud.hideBoss'),
      showScreen: method('hud.showScreen'),
      banner: method('hud.banner'),
      toast: method('hud.toast'),
      comboPop: method('hud.comboPop'),
      killPopup: method('hud.killPopup'),
      showGameOver: method('hud.showGameOver'),
      setWarning: method('hud.setWarning'),
    },
    audio: {
      resume: method('audio.resume'),
      startMusic: method('audio.startMusic'),
      stopMusic: method('audio.stopMusic'),
      setIntensity: method('audio.setIntensity'),
      laserStop: method('audio.laserStop'),
    },
    input: { lock: method('input.lock'), unlock: method('input.unlock') },
  };
  return { ctx, storage, calls };
}

describe('GameSession', () => {
  it('locks the UTC combo mission at launch and celebrates once without adding points', () => {
    const { ctx, storage } = createFixture();
    const story = { enabled: false };
    const game = new GameSession({ ...ctx, story } as any, { storage: storage as any });
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-21T23:59:59Z'));
    try {
      game.start();
      const target = game.comboTarget;
      expect(target).toBeGreaterThanOrEqual(3);
      expect(target).toBeLessThanOrEqual(6);
      clock.mockReturnValue(Date.parse('2026-12-22T00:00:00Z'));
      game.registerKill(100);
      game.updateCombo(4);
      for (let i = 1; i < target; i++) game.registerKill(100);
      expect(ctx.hud.toast).not.toHaveBeenCalled();
      const previous = game.score;
      game.registerKill(100);
      expect(game.score - previous).toBe(100 + 25 * (target - 1));
      expect(ctx.hud.toast).toHaveBeenCalledOnce();
      game.updateCombo(4);
      for (let i = 0; i <= target; i++) game.registerKill(100);
      expect(ctx.hud.toast).toHaveBeenCalledOnce();
      expect(game.bestCombo).toBe(target + 1);
      expect(game.comboTarget).toBe(target);
      game.start();
      expect(game.comboTarget).not.toBe(target);
      expect(game.bestCombo).toBe(0);
      story.enabled = true;
      game.start();
      expect(game.comboTarget).toBe(0);
    } finally {
      clock.mockRestore();
    }
  });

  it('starts a clean run and locks input outside autotest mode', () => {
    const { ctx, storage } = createFixture();
    const game = new GameSession(ctx as any, { storage: storage as any });
    game.score = 500;
    game.start();
    expect(game.state).toBe('playing');
    expect(game.score).toBe(0);
    expect(ctx.enemies.startWaves).toHaveBeenCalledOnce();
    expect(ctx.input.lock).toHaveBeenCalledOnce();
  });

  it('starts the wave runner and environment in the chosen chapter', () => {
    const { ctx, storage } = createFixture();
    const game = new GameSession(ctx as any, { storage: storage as any });
    game.start(6);
    expect(ctx.enemies.startWaves).toHaveBeenCalledOnce();
    expect(ctx.enemies.startWaves).toHaveBeenCalledWith(6);
    expect(ctx.env.reset).toHaveBeenCalledWith(6);
  });

  it('applies combo scoring and player kill effects', () => {
    const { ctx, storage } = createFixture();
    const game = new GameSession(ctx as any, { storage: storage as any });
    game.registerKill(100);
    game.registerKill(100, { x: 1 } as any);
    expect(game.score).toBe(225);
    expect(game.kills).toBe(2);
    expect(ctx.hud.comboPop).toHaveBeenCalledOnce();
    expect(ctx.player.onKill).toHaveBeenCalledTimes(2);
  });

  it('stores a new high score during game over', () => {
    const { ctx, storage } = createFixture();
    const game = new GameSession(ctx as any, { storage: storage as any });
    game.score = 400;
    game.finishGameOver();
    expect(game.hi).toBe(400);
    expect(storage.getItem('neonvoid.hi')).toBe('400');
    expect(ctx.hud.showGameOver).toHaveBeenCalledWith(400, 4, 0, true);
  });
});
