import { afterEach, describe, expect, it, vi } from 'vitest';
import { RuntimeMetrics } from './metrics.js';

function createContext(overrides: Record<string, unknown> = {}): any {
  return {
    enemies: { aliveCount: () => 4 },
    proj: { n: 12, missiles: [{ active: true }, { active: false }] },
    fx: { n: 30 },
    game: { state: 'playing' },
    settings: { quality: 'high' },
    hud: { banner: vi.fn() },
    ...overrides,
  } as any;
}

describe('RuntimeMetrics', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([['ultra', 'dark'], ['high', 'light'], ['ultra', 'light']])(
    'recovers quickly from sustained stutter on %s %s without changing preferences',
    (quality, theme) => {
      const onAutoDownshift = vi.fn();
      const metrics = new RuntimeMetrics({ onAutoDownshift });
      const ctx = createContext({ settings: { quality, theme } });
      for (let i = 0; i < 20; i++) metrics.frame(0.05, ctx);
      expect(onAutoDownshift).not.toHaveBeenCalled();
      for (let i = 0; i < 30; i++) metrics.frame(0.05, ctx);
      expect(onAutoDownshift).toHaveBeenCalledTimes(1);
      for (let i = 0; i < 50; i++) metrics.frame(0.05, ctx);
      expect(onAutoDownshift).toHaveBeenCalledTimes(2);
      for (let i = 0; i < 400; i++) metrics.frame(1 / 60, ctx);
      expect(onAutoDownshift).toHaveBeenCalledTimes(2);
      expect(ctx.hud.banner).not.toHaveBeenCalled();
      expect(ctx.settings).toEqual({ quality, theme });
    },
  );

  it('offers a lower tier only if the temporary resolution steps do not help', () => {
    const metrics = new RuntimeMetrics();
    const ctx = createContext({ settings: { quality: 'ultra', theme: 'dark' } });
    for (let i = 0; i < 100; i++) metrics.frame(0.05, ctx);
    expect(metrics.qualityOfferPending).toBe(false);
    for (let i = 0; i < 100; i++) metrics.frame(0.05, ctx);
    expect(metrics.qualityOfferPending).toBe(true);
    metrics.qualityOfferPending = false;
    for (let i = 0; i < 300; i++) metrics.frame(0.05, ctx);
    expect(ctx.hud.banner).toHaveBeenCalledTimes(1);
    expect(metrics.qualityOfferPending).toBe(false);
    expect(ctx.settings.quality).toBe('ultra');
  });

  it('ignores isolated stalls, hidden tabs, pause and samples from a previous display mode', () => {
    const onAutoDownshift = vi.fn();
    const metrics = new RuntimeMetrics({ onAutoDownshift });
    const ctx = createContext({ settings: { quality: 'ultra', theme: 'dark' } });
    const frames = (count: number, dt = 0.05) => {
      for (let i = 0; i < count; i++) metrics.frame(dt, ctx);
    };
    frames(120, 1 / 60);
    frames(1, 2);
    frames(120, 1 / 60);
    vi.stubGlobal('document', { visibilityState: 'hidden' });
    frames(100);
    vi.stubGlobal('document', { visibilityState: 'visible' });
    frames(26);
    ctx.game.state = 'paused';
    frames(100);
    ctx.game.state = 'playing';
    frames(26);
    ctx.settings.theme = 'light';
    frames(26);
    expect(onAutoDownshift).not.toHaveBeenCalled();
  });
  it('records frame percentiles, maxima and pool misses', () => {
    const metrics = new RuntimeMetrics({ enabled: true, logger: { info: vi.fn() } as any });
    const ctx = createContext();
    metrics.recordPoolMiss('bullets');
    metrics.recordSeparationChecks(6);
    metrics.frame(0.01, ctx);
    metrics.frame(0.02, ctx);
    const snapshot = metrics.snapshot();
    expect(snapshot.frames).toBe(2);
    expect(snapshot.averageFrameMs).toBeCloseTo(15);
    expect(snapshot.p95FrameMs).toBe(20);
    expect(snapshot.poolMisses).toEqual({ bullets: 1 });
    expect(snapshot.peakSeparationChecks).toBe(6);
    expect(snapshot.maxima).toEqual({ enemies: 4, bullets: 12, missiles: 1, particles: 30 });
  });

  it('keeps debug metrics disabled without blocking the quality advisor', () => {
    const metrics = new RuntimeMetrics();
    const ctx = createContext();
    metrics.recordPoolMiss('bullets');
    metrics.frame(0.02, ctx);
    expect(metrics.snapshot().frames).toBe(0);
    expect(metrics.snapshot().poolMisses).toEqual({});
  });

  it('suggests low quality only after sustained poor high-quality performance', () => {
    const metrics = new RuntimeMetrics();
    const ctx = createContext();
    for (let i = 0; i < 340; i++) metrics.frame(0.05, ctx);
    expect(ctx.hud.banner).toHaveBeenCalledTimes(1);
    expect(ctx.hud.banner).toHaveBeenCalledWith(
      '检测到持续卡顿',
      '要降低画质吗？暂停后可选择。',
      4.2,
    );
    for (let i = 0; i < 340; i++) metrics.frame(0.05, ctx);
    expect(ctx.hud.banner).toHaveBeenCalledTimes(1);
  });

  it('fires the auto-downshift once alongside the banner on sustained stutter', () => {
    const onAutoDownshift = vi.fn();
    const metrics = new RuntimeMetrics({ onAutoDownshift });
    const ctx = createContext();
    for (let i = 0; i < 340; i++) metrics.frame(0.05, ctx);
    expect(onAutoDownshift).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 340; i++) metrics.frame(0.05, ctx);
    expect(onAutoDownshift).toHaveBeenCalledTimes(1);
  });

  it('does not auto-downshift during stable play or while low quality is selected', () => {
    const onAutoDownshift = vi.fn();
    const stableMetrics = new RuntimeMetrics({ onAutoDownshift });
    const stableCtx = createContext();
    for (let i = 0; i < 2000; i++) stableMetrics.frame(0.016, stableCtx);
    expect(onAutoDownshift).not.toHaveBeenCalled();

    const lowMetrics = new RuntimeMetrics({ onAutoDownshift });
    const lowCtx = createContext({ settings: { quality: 'low' } });
    for (let i = 0; i < 500; i++) lowMetrics.frame(0.05, lowCtx);
    expect(onAutoDownshift).not.toHaveBeenCalled();
  });
});
