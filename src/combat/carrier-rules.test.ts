import { describe, expect, it } from 'vitest';
import { carrierMode, escortThreat, inBarrage, live, suppressionDamage, targetRank } from './carrier-rules.js';

const origin = { x: 0, y: 0, z: 0 };
const scout = { active: true, isBoss: false, hp: 18, spawnT: 0.15, pos: origin };
const boss = { ...scout, isBoss: true };

describe('carrier targeting', () => {
  it('prefers the lock inside the preview margin and ranks other contacts by distance to center', () => {
    const edge = { x: 0.949, y: -0.949, z: 0.999 };
    expect(targetRank(edge, true)).toBeLessThan(targetRank(origin, false));
    expect(targetRank(edge, false)).toBeGreaterThan(targetRank(origin, false));
    for (const delta of [{ x: -0.95 }, { y: 0.95 }, { z: 1 }, { z: -1 }, { x: NaN }]) {
      expect(targetRank({ ...origin, ...delta }, true)).toBe(Infinity);
    }
  });

  it('uses the same open 3D radius to preview a barrage and apply its hits', () => {
    const rim = { ...scout, pos: { x: 36, y: 48, z: 60.3 } };
    const inside = { ...scout, pos: { x: 36, y: 48, z: 60 } };
    const boundary = { ...scout, pos: { x: 0, y: 0, z: -85 } };
    for (const e of [rim, boundary]) {
      expect(inBarrage(e, origin)).toBe(false);
      expect(carrierMode(scout, 2, [scout, e])).toBe('missile');
    }
    const group = [scout, inside, boss];
    expect(inBarrage(inside, origin)).toBe(true);
    expect(carrierMode(scout, 2, group)).toBe('barrage');
    expect(carrierMode(scout, 1, group)).toBe('laser');
    expect(carrierMode(boss, 3, group)).toBe('laser');
  });

  it('rejects recycled, dead, tutorial and materializing contacts across all support rules', () => {
    expect(live(scout)).toBe(true);
    for (const delta of [{ active: false }, { hp: 0 }, { tutorial: true }, { spawnT: 0.151 }]) {
      const e = { ...scout, ...delta };
      expect(live(e)).toBe(false);
      expect(escortThreat(e)).toBe(false);
      expect(suppressionDamage(e, origin)).toBe(0);
      expect(carrierMode(scout, 2, [scout, e])).toBe('missile');
    }
  });

  it('includes the gun range limit but leaves the final hit to the pilot', () => {
    expect(escortThreat(boss)).toBe(false);
    expect(suppressionDamage(boss, origin)).toBe(0);
    expect(suppressionDamage(scout, { ...origin, y: 420 })).toBe(5);
    expect(suppressionDamage(scout, { ...origin, y: 420.1 })).toBe(0);
    expect(suppressionDamage({ ...scout, hp: 1.5 }, origin)).toBe(0.5);
    expect(suppressionDamage({ ...scout, hp: 1 }, origin)).toBe(0);
  });
});
