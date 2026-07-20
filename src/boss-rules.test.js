
import { describe, expect, it } from 'vitest';
import {
  advanceBossPattern,
  bossHpScale,
  bossMovementProfile,
  bossPatternSetup,
} from './boss-rules.js';

describe('boss rules', () => {
  it('applies per-kind health and movement profiles', () => {
    expect(bossHpScale(0)).toBe(1);
    expect(bossHpScale(1)).toBe(0.85);
    expect(bossHpScale(2)).toBe(1.25);
    expect(bossMovementProfile(1, 2)).toEqual({ far: 220, near: 140, speed: 23 });
  });

  it('advances through each kind pattern cycle', () => {
    expect(advanceBossPattern(0, 0, 1, 1).pattern).toBe('rest');
    expect(advanceBossPattern(1, 1, 2, 1).pattern).toBe('missiles');
    expect(advanceBossPattern(2, 1, 3, 1).pattern).toBe('brood');
  });

  it('scales volley counts and rest windows', () => {
    expect(bossPatternSetup('volley', 3, 2)).toEqual({
      duration: 2.6,
      volleyCount: 11,
      shotDelay: 0.4,
    });
    expect(bossPatternSetup('rest', 3, 4).duration).toBe(0.8);
  });
});
