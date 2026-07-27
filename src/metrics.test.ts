
import { describe, expect, it, vi } from 'vitest';
import { RuntimeMetrics } from './metrics.js';

function createContext(): any {
  return {
    enemies: { aliveCount: () => 4 },
    proj: { n: 12, missiles: [{ active: true }, { active: false }] },
    fx: { n: 30 },
  } as any;
}

describe('RuntimeMetrics', () => {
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

  it('does nothing when disabled', () => {
    const metrics = new RuntimeMetrics();
    metrics.recordPoolMiss('bullets');
    metrics.frame(0.02, createContext());
    expect(metrics.snapshot().frames).toBe(0);
    expect(metrics.snapshot().poolMisses).toEqual({});
  });
});
