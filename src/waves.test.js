
import { describe, expect, it } from 'vitest';
import {
  createWavePlan,
  getAimSpread,
  getAttackCaps,
  getUnlockedEnemyTypes,
} from './waves.js';

describe('wave rules', () => {
  it('creates the fixed opening wave', () => {
    expect(createWavePlan(1)).toEqual({
      kind: 'opening',
      queue: ['scout', 'scout', 'scout'],
      spawnDelay: 0.4,
    });
  });

  it('creates a boss plan every five waves', () => {
    expect(createWavePlan(10)).toEqual({
      kind: 'boss',
      bossLevel: 2,
      queue: ['scout', 'scout'],
      spawnDelay: 4,
    });
  });

  it('unlocks enemy types by wave', () => {
    expect(getUnlockedEnemyTypes(2)).toEqual(['scout']);
    expect(getUnlockedEnemyTypes(4)).toEqual(['scout', 'kamikaze', 'gunship']);
    expect(getUnlockedEnemyTypes(6)).toEqual(['scout', 'kamikaze', 'gunship', 'heavy']);
  });

  it('uses an injected random source and adds elite ships', () => {
    const wave11 = createWavePlan(11, () => 0);
    expect(wave11.queue.at(-1)).toBe('elite');
    expect(wave11.queue.slice(0, -1).every((type) => type === 'scout')).toBe(true);

    const wave17 = createWavePlan(17, () => 0.999);
    expect(wave17.queue.filter((type) => type === 'elite')).toHaveLength(2);
    expect(wave17.queue.some((type) => type === 'heavy')).toBe(true);
  });

  it('caps aim accuracy and simultaneous attackers', () => {
    expect(getAimSpread(1)).toBeCloseTo(0.107);
    expect(getAimSpread(100)).toBe(0.02);
    expect(getAttackCaps(1)).toEqual({ attackers: 2, divers: 1 });
    expect(getAttackCaps(20)).toEqual({ attackers: 5, divers: 2 });
  });
});
