// Shared arcade leaderboard client. Validation and formatting are pure
// functions (unit-tested); the fetch wrappers accept an injectable fetchFn
// and always fail soft so network problems never break the game.

// Overridable via VITE_LEADERBOARD_API (e.g. a staging Workers deployment).
// Falls back to the production endpoint when the env var is unset.
//
// NOTE: leaderboard *backend* security (rate limiting, score validation,
// auth, abuse protection) lives in the external Cloudflare Worker
// `guan-arcade-api`, which is NOT part of this repo. Only the client half
// (this file) is in scope here; see architecture review item 8.
export const LEADERBOARD_API =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_LEADERBOARD_API) ||
  'https://guan-arcade-api.xiaowang01.workers.dev';
export const LEADERBOARD_GAME = 'neon-void';
export const PLAYER_NAME_KEY = 'neonvoid.name';
export const NAME_MAX_LENGTH = 16;
export const SCORE_MIN = 1;
export const SCORE_MAX = 1e9;

export function sanitizeName(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, NAME_MAX_LENGTH);
}

// API accepts integers in [1, 1e9]; returns null for anything unsendable.
export function sanitizeScore(raw) {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < SCORE_MIN || n > SCORE_MAX) return null;
  return n;
}

export function loadPlayerName(storage) {
  try {
    return sanitizeName(storage?.getItem(PLAYER_NAME_KEY) ?? '');
  } catch {
    return '';
  }
}

export function savePlayerName(storage, name) {
  const clean = sanitizeName(name);
  if (!clean) return;
  try {
    storage?.setItem(PLAYER_NAME_KEY, clean);
  } catch {
    // storage unavailable - the name simply won't be remembered
  }
}

// Keep only well-formed rows so a malformed API response can't break the UI.
export function normalizeEntries(raw) {
  if (!Array.isArray(raw)) return [];
  const entries = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const name = sanitizeName(item.name);
    const score = sanitizeScore(item.score);
    if (!name || score === null) continue;
    entries.push({ name, score, at: typeof item.at === 'string' ? item.at : '' });
  }
  return entries;
}

export async function fetchLeaderboard({ limit = 20, fetchFn = globalThis.fetch } = {}) {
  const url = `${LEADERBOARD_API}/api/leaderboard?game=${LEADERBOARD_GAME}&limit=${limit}`;
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`leaderboard http ${res.status}`);
  const data = await res.json();
  return normalizeEntries(data?.entries);
}

export async function submitScore({ name, score, fetchFn = globalThis.fetch }) {
  const cleanName = sanitizeName(name);
  const cleanScore = sanitizeScore(score);
  if (!cleanName) throw new Error('invalid-name');
  if (cleanScore === null) throw new Error('invalid-score');
  const res = await fetchFn(`${LEADERBOARD_API}/api/score`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ game: LEADERBOARD_GAME, name: cleanName, score: cleanScore }),
  });
  if (!res.ok) throw new Error(`submit http ${res.status}`);
  const data = await res.json();
  if (!data?.ok) throw new Error('submit-rejected');
  return {
    rank: Number.isFinite(Number(data.rank)) ? Number(data.rank) : null,
    total: Number.isFinite(Number(data.total)) ? Number(data.total) : null,
  };
}
