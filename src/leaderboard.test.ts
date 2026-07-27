import { describe, expect, it, vi } from 'vitest';
import {
  fetchLeaderboard,
  LEADERBOARD_API,
  loadPlayerName,
  normalizeEntries,
  PLAYER_NAME_KEY,
  sanitizeName,
  sanitizeScore,
  savePlayerName,
  submitScore,
} from './leaderboard';

function createStorage(initial = {}): any {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => (values.has(key) ? values.get(key) : null),
    setItem: (key: string, value: string) => values.set(key, String(value)),
    values,
  } as any;
}

function jsonResponse(data: any, ok = true, status = 200) {
  return { ok, status, json: async () => data };
}

describe('sanitizeName', () => {
  it('trims whitespace and cuts to 16 characters', () => {
    expect(sanitizeName('  王小明  ')).toBe('王小明');
    expect(sanitizeName('a'.repeat(30))).toBe('a'.repeat(16));
  });

  it('returns empty string for non-strings and blanks', () => {
    expect(sanitizeName(null)).toBe('');
    expect(sanitizeName(42)).toBe('');
    expect(sanitizeName('   ')).toBe('');
  });
});

describe('sanitizeScore', () => {
  it('floors valid scores inside [1, 1e9]', () => {
    expect(sanitizeScore(1234.9)).toBe(1234);
    expect(sanitizeScore('500')).toBe(500);
    expect(sanitizeScore(1)).toBe(1);
    expect(sanitizeScore(1e9)).toBe(1e9);
  });

  it('rejects zero, negatives, overflow and garbage', () => {
    expect(sanitizeScore(0)).toBeNull();
    expect(sanitizeScore(-10)).toBeNull();
    expect(sanitizeScore(1e9 + 1)).toBeNull();
    expect(sanitizeScore('abc')).toBeNull();
    expect(sanitizeScore(Infinity)).toBeNull();
  });
});

describe('loadPlayerName / savePlayerName', () => {
  it('remembers the last used name', () => {
    const storage = createStorage();
    savePlayerName(storage, '  ACE  ');
    expect(storage.values.get(PLAYER_NAME_KEY)).toBe('ACE');
    expect(loadPlayerName(storage)).toBe('ACE');
  });

  it('skips empty names and survives broken storage', () => {
    const storage = createStorage();
    savePlayerName(storage, '   ');
    expect(storage.values.has(PLAYER_NAME_KEY)).toBe(false);
    const broken = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('denied'); },
    };
    expect(loadPlayerName(broken)).toBe('');
    expect(() => savePlayerName(broken, 'ACE')).not.toThrow();
  });
});

describe('normalizeEntries', () => {
  it('keeps well-formed rows and drops the rest', () => {
    expect(normalizeEntries([
      { name: 'ACE', score: 900, at: '2026-07-20T00:00:00Z' },
      { name: '', score: 100 },
      { name: 'BAD', score: 0 },
      null,
      { name: 'OK', score: '250' },
    ])).toEqual([
      { name: 'ACE', score: 900, at: '2026-07-20T00:00:00Z' },
      { name: 'OK', score: 250, at: '' },
    ]);
  });

  it('returns an empty list for non-arrays', () => {
    expect(normalizeEntries(null)).toEqual([]);
    expect(normalizeEntries({})).toEqual([]);
  });
});

describe('fetchLeaderboard', () => {
  it('requests the game top list and normalizes entries', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({
      game: 'neon-void',
      entries: [{ name: 'ACE', score: 900, at: 'x' }],
    })) as any;
    const entries = await fetchLeaderboard({ limit: 20, fetchFn });
    expect(fetchFn).toHaveBeenCalledWith(`${LEADERBOARD_API}/api/leaderboard?game=neon-void&limit=20`);
    expect(entries).toEqual([{ name: 'ACE', score: 900, at: 'x' }]);
  });

  it('throws on http errors so the caller can degrade gracefully', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({}, false, 503)) as any;
    await expect(fetchLeaderboard({ fetchFn })).rejects.toThrow('leaderboard http 503');
  });
});

describe('submitScore', () => {
  it('posts the sanitized payload and returns rank info', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ ok: true, rank: 3, total: 57 })) as any;
    const result = await submitScore({ name: ' ACE ', score: 900.9, fetchFn });
    expect(result).toEqual({ rank: 3, total: 57 });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe(`${LEADERBOARD_API}/api/score`);
    expect(JSON.parse(init.body)).toEqual({ game: 'neon-void', name: 'ACE', score: 900 });
  });

  it('rejects invalid names and scores before any network call', async () => {
    const fetchFn = vi.fn() as any;
    await expect(submitScore({ name: '  ', score: 100, fetchFn })).rejects.toThrow('invalid-name');
    await expect(submitScore({ name: 'ACE', score: 0, fetchFn })).rejects.toThrow('invalid-score');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('throws when the API answers with an error or ok=false', async () => {
    await expect(submitScore({
      name: 'ACE', score: 10,
      fetchFn: vi.fn(async () => jsonResponse({}, false, 429)) as any,
    })).rejects.toThrow('submit http 429');
    await expect(submitScore({
      name: 'ACE', score: 10,
      fetchFn: vi.fn(async () => jsonResponse({ ok: false })) as any,
    })).rejects.toThrow('submit-rejected');
  });
});
