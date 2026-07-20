import { describe, expect, it } from 'vitest';
import {
  META_KEY,
  addRunScore,
  isShipUnlocked,
  isSkinUnlocked,
  loadMeta,
  newlyUnlocked,
  normalizeMeta,
  saveMeta,
  shipUnlockThreshold,
  skinUnlockThreshold,
  unlockProgress,
} from './progression.js';

function createStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    values,
  };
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
    const broken = { getItem() { throw new Error('denied'); } };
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
    const broken = { setItem() { throw new Error('denied'); } };
    expect(() => saveMeta(broken, { totalScore: 5 })).not.toThrow();
  });
});

describe('ship unlocks', () => {
  it('keeps interceptor free and gates striker/phantom by lifetime score', () => {
    expect(isShipUnlocked('interceptor', 0)).toBe(true);
    expect(isShipUnlocked('striker', 29999)).toBe(false);
    expect(isShipUnlocked('striker', 30000)).toBe(true);
    expect(isShipUnlocked('phantom', 99999)).toBe(false);
    expect(isShipUnlocked('phantom', 100000)).toBe(true);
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
    expect(isSkinUnlocked('gold', 14999)).toBe(false);
    expect(isSkinUnlocked('gold', 15000)).toBe(true);
    expect(skinUnlockThreshold('crimson')).toBe(60000);
    expect(skinUnlockThreshold('sakura')).toBe(150000);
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
    expect(newlyUnlocked(29000, 61000)).toEqual([
      { kind: 'ship', id: 'striker' },
      { kind: 'skin', id: 'crimson' },
    ]);
  });

  it('returns an empty list when nothing was crossed', () => {
    expect(newlyUnlocked(0, 1000)).toEqual([]);
    expect(newlyUnlocked(200000, 300000)).toEqual([]);
  });
});
