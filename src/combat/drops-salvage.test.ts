import { afterEach, describe, expect, it } from 'vitest';
import { choosePowerupType, setSalvageDropBias } from './drops.js';

afterEach(() => setSalvageDropBias(false));

describe('salvage powerup weighting', () => {
  it('keeps the normal W share at 25%', () => {
    setSalvageDropBias(false);
    expect(choosePowerupType(0.74)).toBe('M');
    expect(choosePowerupType(0.75)).toBe('W');
  });

  it('raises the salvage-mode W share to 35%', () => {
    setSalvageDropBias(true);
    expect(choosePowerupType(0.64)).toBe('M');
    expect(choosePowerupType(0.65)).toBe('W');
    expect(choosePowerupType(0.99)).toBe('W');
  });
});
