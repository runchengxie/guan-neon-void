
import { describe, expect, it } from 'vitest';
import { comboMultiplier, scoreForKill } from './scoring.js';

describe('comboMultiplier', () => {
  it('starts at one and increases by 0.25 per extra kill', () => {
    expect(comboMultiplier(0)).toBe(1);
    expect(comboMultiplier(1)).toBe(1);
    expect(comboMultiplier(2)).toBe(1.25);
    expect(comboMultiplier(5)).toBe(2);
  });

  it('caps the bonus after 16 extra kills', () => {
    expect(comboMultiplier(17)).toBe(5);
    expect(comboMultiplier(100)).toBe(5);
  });
});

describe('scoreForKill', () => {
  it('applies the combo multiplier and rounds down', () => {
    expect(scoreForKill(130, 2)).toBe(162);
    expect(scoreForKill(100, 5)).toBe(200);
  });
});
