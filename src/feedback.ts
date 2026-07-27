// Wish-pool (许愿池) feedback client. Mirrors the leaderboard module:
// validation and formatting are pure functions (unit-tested); the fetch
// wrapper accepts an injectable fetchFn and always fails soft so network
// problems never break the game. The endpoint is a same-origin Cloudflare
// Pages Function (functions/api/feedback.js), so no external domain or CORS
// handling is needed.

export const FEEDBACK_GAME = 'neon-void';
export const FEEDBACK_API = '/api/feedback';
export const FEEDBACK_MAX_LENGTH = 280;

// Trim and clamp to the max length; returns '' for non-strings or blanks so
// the caller can reject empty submissions without a separate check.
export function sanitizeFeedback(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, FEEDBACK_MAX_LENGTH);
}

interface SubmitFeedbackArgs {
  text: unknown;
  game?: string;
  fetchFn?: typeof globalThis.fetch;
}

export async function submitFeedback({ text, game = FEEDBACK_GAME, fetchFn = globalThis.fetch }: SubmitFeedbackArgs): Promise<{ ok: boolean }> {
  const clean = sanitizeFeedback(text);
  if (!clean) throw new Error('invalid-feedback');
  const res = await fetchFn(FEEDBACK_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ game, text: clean }),
  });
  if (!res.ok) throw new Error(`feedback http ${res.status}`);
  const data = await res.json();
  if (!data?.ok) throw new Error('feedback-rejected');
  return { ok: true };
}
