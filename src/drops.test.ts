
import { describe, expect, it } from 'vitest';
import {
  chooseBossSustainDrop,
  choosePowerupType,
  enemyDropChance,
} from './drops';

describe('drop rules', () => {
  it('maps the drop roll to the expected powerup', () => {
    expect(choosePowerupType(0)).toBe('H');
    expect(choosePowerupType(0.28)).toBe('S');
    expect(choosePowerupType(0.5)).toBe('M');
    expect(choosePowerupType(0.75)).toBe('W');
  });

  it('returns the configured enemy drop chance', () => {
    expect(enemyDropChance('scout')).toBe(0.13);
    expect(enemyDropChance('heavy')).toBe(0.55);
    expect(enemyDropChance('elite')).toBe(0.65);
    expect(enemyDropChance('unknown' as any)).toBe(0);
  });

  it('chooses a boss sustain drop from a fixed roll', () => {
    expect(chooseBossSustainDrop(0.49)).toBe('H');
    expect(chooseBossSustainDrop(0.5)).toBe('S');
  });
});
