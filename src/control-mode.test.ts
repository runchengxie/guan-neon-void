import { describe, expect, it } from 'vitest';
import {
  CONTROL_MODE_KEY,
  detectDefaultMode,
  loadControlMode,
  saveControlMode,
  steerDelta,
} from './control-mode.js';

function createStorage(initial = {}): any {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => (values.has(key) ? values.get(key) : null),
    setItem: (key: string, value: string) => values.set(key, value),
    values,
  } as any;
}

describe('detectDefaultMode', () => {
  it('prefers desktop whenever a fine pointer exists (hybrid devices)', () => {
    expect(detectDefaultMode({ finePointer: true, coarsePointer: true, hasTouch: true })).toBe('desktop');
    expect(detectDefaultMode({ finePointer: true })).toBe('desktop');
  });

  it('selects touch for coarse-pointer or touch-only devices', () => {
    expect(detectDefaultMode({ coarsePointer: true, hasTouch: true })).toBe('touch');
    expect(detectDefaultMode({ hasTouch: true })).toBe('touch');
  });

  it('falls back to desktop when nothing is detected', () => {
    expect(detectDefaultMode({})).toBe('desktop');
    expect(detectDefaultMode()).toBe('desktop');
  });
});

describe('loadControlMode / saveControlMode', () => {
  it('round-trips a saved mode', () => {
    const storage = createStorage();
    saveControlMode(storage, 'touch');
    expect(loadControlMode(storage, 'desktop')).toBe('touch');
  });

  it('ignores invalid stored values and invalid saves', () => {
    const storage = createStorage({ [CONTROL_MODE_KEY]: 'gamepad' });
    expect(loadControlMode(storage, 'desktop')).toBe('desktop');
    saveControlMode(storage, 'gamepad' as any);
    expect(storage.values.get(CONTROL_MODE_KEY)).toBe('gamepad');
    expect(loadControlMode(storage, 'touch')).toBe('touch');
  });

  it('survives a throwing storage', () => {
    const broken = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('denied'); },
    } as any;
    expect(loadControlMode(broken, 'touch')).toBe('touch');
    expect(() => saveControlMode(broken, 'desktop')).not.toThrow();
  });
});

describe('steerDelta', () => {
  it('is zero at rest and keeps the deflection sign', () => {
    expect(steerDelta(0, 1 / 60)).toBe(0);
    expect(steerDelta(0.5, 1 / 60)).toBeGreaterThan(0);
    expect(steerDelta(-0.5, 1 / 60)).toBeLessThan(0);
  });

  it('responds quadratically for fine aiming', () => {
    const small = steerDelta(0.25, 1 / 60);
    const full = steerDelta(1, 1 / 60);
    expect(full / small).toBeCloseTo(16, 5);
  });

  it('scales linearly with dt (frame-rate independent)', () => {
    expect(steerDelta(1, 0.02)).toBeCloseTo(steerDelta(1, 0.01) * 2, 10);
  });
});
