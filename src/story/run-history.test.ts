import { describe, expect, it, vi } from 'vitest';
import { GameSession } from '../core/game-session.js';
import type { RuntimeContext } from '../types/runtime.js';
import { defeatTip } from '../ui/run-recap.js';
import { CHAPTERS } from './chapters.js';
import { createRunHistory, trackBossEncounters } from './run-history.js';

function fixture() {
  const values = new Map<string, string>([['neonvoid.hi', '40']]);
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } as unknown as Storage;
  const noop = () => {};
  const ctx = {
    story: { enabled: false },
    player: { reset: noop, onKill: noop },
    input: { lock: noop, unlock: noop },
    enemies: { reset: noop, startWaves: vi.fn(), wave: 5 },
    fx: { reset: noop }, proj: { reset: noop }, env: { reset: noop },
    audio: { resume: noop, startMusic: noop, stopMusic: noop, setIntensity: noop, laserStop: noop },
    hud: {
      setWave: noop, hideBoss: noop, showScreen: noop, setWarning: noop, banner: noop,
      showGameOver: vi.fn(), showVictory: vi.fn(),
    },
  } as unknown as RuntimeContext;
  const history = createRunHistory(storage);
  const spawn = vi.fn();
  const defeated = vi.fn();
  const game = new GameSession(ctx, {
    storage, onBossSpawn: spawn, onBossDefeated: defeated, onVictory: vi.fn(), onGameOver: vi.fn(),
  });
  trackBossEncounters(game, history);
  game.onPracticeEnd = vi.fn();
  return { game, history, ctx, storage, values, spawn, defeated };
}

describe('flight records', () => {
  it('reports the chapter being entered even if the previous boss wave is still displayed', () => {
    const { game, ctx } = fixture();
    game.start(6);
    game.gameOver('collision');
    ctx.enemies.wave = 7;
    game.finishGameOver();
    expect(ctx.hud.showGameOver).toHaveBeenCalledWith(0, 6, 0, false);
    game.start();
    expect(game.deathWave).toBe(0);
  });

  it('unlocks only encountered bosses and advances checkpoints only in Story', () => {
    const { game, history, storage, spawn, defeated } = fixture();
    game.start();
    expect(history.canPractice(CHAPTERS[0])).toBe(false);
    game.onBossSpawn(0, 'variant');
    expect(spawn).toHaveBeenCalledWith(0, 'variant');
    game.onBossDefeated(0);
    expect(defeated).toHaveBeenCalledWith(0);
    expect(history.checkpoint).toBeUndefined();
    game.ctx.story!.enabled = true;
    game.onBossDefeated(0);
    const reloaded = createRunHistory(storage);
    expect(reloaded.checkpoint).toBe(CHAPTERS[1]);
    expect(reloaded.canPractice(CHAPTERS[0])).toBe(true);
    expect(reloaded.canPractice(CHAPTERS[1])).toBe(false);
    reloaded.complete();
    expect(createRunHistory(storage).checkpoint).toBeUndefined();
    expect(createRunHistory(storage).canPractice(CHAPTERS[0])).toBe(true);
  });

  it('rejects malformed saves and keeps progress in memory when storage is blocked', () => {
    const { storage } = fixture();
    storage.setItem('neonvoid.checkpoint', '30');
    storage.setItem('neonvoid.encounter.ch1', 'false');
    const history = createRunHistory(storage);
    expect(history.checkpoint).toBeUndefined();
    expect(history.canPractice(CHAPTERS[0])).toBe(false);
    const fail = () => { throw new Error('quota'); };
    const local = createRunHistory({ getItem: fail, setItem: fail, removeItem: fail });
    local.encounter(5);
    local.enter(26);
    expect(local.checkpoint).toBe(CHAPTERS[5]);
    expect(local.canPractice(CHAPTERS[5])).toBe(true);
    local.complete();
    expect(local.checkpoint).toBeUndefined();
  });

  it.each([true, false])('isolates a practice result (win=%s) from the next ranked run', won => {
    const { game, values, history, ctx, spawn, defeated } = fixture();
    history.enter(16);
    history.encounter(0);
    const before = new Map(values);
    game.start(5, { practice: true });
    expect(game.comboTarget).toBe(0);
    expect(ctx.enemies.startWaves).toHaveBeenCalledWith(5);
    game.onBossSpawn(0);
    game.registerKill(500);
    if (won) {
      game.pendingUpgrade = true;
      game.onBossDefeated(0);
      expect(game.state).toBe('victory');
      expect(game.pendingUpgrade).toBe(false);
    } else {
      game.gameOver('missile');
      game.gameOver('collision');
      expect(game.deathCause).toBe('missile');
      game.finishGameOver();
    }
    expect(spawn).not.toHaveBeenCalled();
    expect(defeated).not.toHaveBeenCalled();
    expect(game.onPracticeEnd).toHaveBeenCalledWith(won);
    expect(game.onVictory).not.toHaveBeenCalled();
    expect(game.onGameOver).not.toHaveBeenCalled();
    expect(game.hi).toBe(40);
    expect(values).toEqual(before);
    game.toMenu();
    game.start();
    expect(game.practice).toBe(false);
    expect(game.comboTarget).toBeGreaterThan(0);
    expect(game.deathCause).toBe('unknown');
    game.registerKill(100);
    game.gameOver('bullet');
    game.finishGameOver();
    expect(game.onGameOver).toHaveBeenCalledWith(100);
    expect(values.get('neonvoid.hi')).toBe('100');
  });

  it('gives input-specific advice only when a cause was actually observed', () => {
    expect(defeatTip('missile', false)).toContain('C');
    expect(defeatTip('missile', true)).not.toContain('C');
    expect(defeatTip('bullet', true)).not.toBe(defeatTip('bullet', false));
    expect(defeatTip('collision', true)).not.toBe(defeatTip('kamikaze', true));
    expect(defeatTip('unrecognized', true)).toBe(defeatTip('unknown', false));
  });
});
