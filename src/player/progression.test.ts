import { describe, expect, it } from 'vitest';
import {
  addRunScore,
  FREE_SHIP_TRIAL,
  isShipUnlocked,
  isSkinUnlocked,
  loadMeta,
  META_KEY,
  newlyUnlocked,
  nextUnlock,
  normalizeMeta,
  SHIP_UNLOCKS,
  SKIN_UNLOCKS,
  saveMeta,
  shipUnlockThreshold,
  skinUnlockThreshold,
  UNLOCK_ALL,
  unlockProgress,
} from './progression';

function createStorage(initial = {}): any {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => (values.has(key) ? values.get(key) : null),
    setItem: (key: string, value: string) => values.set(key, String(value)),
    values,
  } as any;
}

describe('normalizeMeta', () => {
  it('floors positive totals and zeroes anything invalid', () => {
    expect(normalizeMeta({ totalScore: 1234.9 })).toEqual({ totalScore: 1234 });
    expect(normalizeMeta({ totalScore: -50 })).toEqual({ totalScore: 0 });
    expect(normalizeMeta({ totalScore: 'abc' })).toEqual({ totalScore: 0 });
    expect(normalizeMeta(null)).toEqual({ totalScore: 0 });
  });
});

describe('loadMeta', () => {
  it('reads a stored meta object', () => {
    const storage = createStorage({ [META_KEY]: JSON.stringify({ totalScore: 42000 }) });
    expect(loadMeta(storage)).toEqual({ totalScore: 42000 });
  });

  it('migrates the legacy high score on first run', () => {
    expect(loadMeta(createStorage(), { legacyHighScore: 35000 })).toEqual({ totalScore: 35000 });
  });

  it('falls back to the migration default on corrupted or throwing storage', () => {
    expect(loadMeta(createStorage({ [META_KEY]: '{oops' }), { legacyHighScore: 7 }))
      .toEqual({ totalScore: 7 });
    const broken = { getItem() { throw new Error('denied'); } } as any;
    expect(loadMeta(broken, { legacyHighScore: 9 })).toEqual({ totalScore: 9 });
  });
});

describe('saveMeta / addRunScore', () => {
  it('accumulates run scores and persists them', () => {
    const storage = createStorage();
    let meta = loadMeta(storage);
    meta = addRunScore(meta, 1200);
    meta = addRunScore(meta, 800.7);
    saveMeta(storage, meta);
    expect(JSON.parse(storage.values.get(META_KEY))).toEqual({ totalScore: 2000 });
  });

  it('ignores invalid or non-positive run scores', () => {
    expect(addRunScore({ totalScore: 100 }, 0)).toEqual({ totalScore: 100 });
    expect(addRunScore({ totalScore: 100 }, -5)).toEqual({ totalScore: 100 });
    expect(addRunScore({ totalScore: 100 }, NaN)).toEqual({ totalScore: 100 });
  });

  it('does not throw on a broken storage', () => {
    const broken = { setItem() { throw new Error('denied'); } } as any;
    expect(() => saveMeta(broken, { totalScore: 5 })).not.toThrow();
  });
});

describe('ship unlocks', () => {
  it('keeps the original ship thresholds and opens all three at zero during the trial', () => {
    expect(SHIP_UNLOCKS).toEqual({ interceptor: 0, striker: 6000, phantom: 30000 });
    const striker = SHIP_UNLOCKS.striker;
    const phantom = SHIP_UNLOCKS.phantom;
    expect(isShipUnlocked('interceptor', 0)).toBe(true);
    if (FREE_SHIP_TRIAL || UNLOCK_ALL) {
      expect(isShipUnlocked('striker', 0)).toBe(true);
      expect(isShipUnlocked('phantom', 0)).toBe(true);
    } else {
      expect(isShipUnlocked('striker', striker - 1)).toBe(false);
      expect(isShipUnlocked('striker', striker)).toBe(true);
      expect(isShipUnlocked('phantom', phantom - 1)).toBe(false);
      expect(isShipUnlocked('phantom', phantom)).toBe(true);
    }
  });

  it('treats unknown ship ids as free (no accidental lockout)', () => {
    expect(shipUnlockThreshold('unknown')).toBe(0);
    expect(isShipUnlocked('unknown', 0)).toBe(true);
  });
});

describe('skin unlocks', () => {
  it('keeps the original six skins free', () => {
    for (const id of ['cyan', 'magenta', 'green', 'orange', 'violet', 'white']) {
      expect(isSkinUnlocked(id, 0)).toBe(true);
    }
  });

  it('gates the reward skins by lifetime score', () => {
    const gold = SKIN_UNLOCKS.gold;
    const crimson = SKIN_UNLOCKS.crimson;
    const sakura = SKIN_UNLOCKS.sakura;
    expect(skinUnlockThreshold('crimson')).toBe(crimson);
    expect(skinUnlockThreshold('sakura')).toBe(sakura);
    if (UNLOCK_ALL) {
      expect(isSkinUnlocked('gold', gold - 1)).toBe(true);
      expect(isSkinUnlocked('gold', gold)).toBe(true);
    } else {
      expect(isSkinUnlocked('gold', gold - 1)).toBe(false);
      expect(isSkinUnlocked('gold', gold)).toBe(true);
    }
  });
});

describe('nextUnlock', () => {
  it('returns the smallest still-locked threshold above the current total', () => {
    const gold = SKIN_UNLOCKS.gold;
    const striker = SHIP_UNLOCKS.striker;
    expect(nextUnlock(0)).toEqual({ kind: 'skin', id: 'gold', threshold: gold });
    expect(nextUnlock(gold - 1)!.id).toBe('gold');
    expect(nextUnlock(gold)!.id).toBe(FREE_SHIP_TRIAL ? 'crimson' : 'striker');
    expect(nextUnlock(SKIN_UNLOCKS.crimson)!.id).toBe(FREE_SHIP_TRIAL ? 'sakura' : 'phantom');
    expect(nextUnlock(striker)!.threshold).toBe(SKIN_UNLOCKS.crimson);
  });

  it('returns null once every reward is unlocked', () => {
    const maxT = Math.max(...Object.values(SHIP_UNLOCKS), ...Object.values(SKIN_UNLOCKS));
    expect(nextUnlock(maxT + 1)).toBeNull();
  });
});

describe('unlockProgress', () => {
  it('reports remaining score and ratio for locked items', () => {
    expect(unlockProgress(30000, 12000)).toEqual({ unlocked: false, remaining: 18000, ratio: 0.4 });
  });

  it('reports unlocked when the threshold is met or free', () => {
    expect(unlockProgress(30000, 30000)).toEqual({ unlocked: true, remaining: 0, ratio: 1 });
    expect(unlockProgress(0, 0)).toEqual({ unlocked: true, remaining: 0, ratio: 1 });
  });
});

describe('newlyUnlocked', () => {
  it('lists everything crossed by the score increase', () => {
    const ships = FREE_SHIP_TRIAL ? [] : [{ kind: 'ship', id: 'striker' }, { kind: 'ship', id: 'phantom' }];
    expect(newlyUnlocked(5000, 31000)).toEqual([...ships, { kind: 'skin', id: 'crimson' }]);
  });

  it('returns an empty list when nothing was crossed', () => {
    expect(newlyUnlocked(0, 1000)).toEqual([]);
    expect(newlyUnlocked(200000, 300000)).toEqual([]);
  });
});
