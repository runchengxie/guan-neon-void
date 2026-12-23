import { describe, expect, it, vi } from 'vitest';
import {
  FEEDBACK_API,
  FEEDBACK_GAME,
  FEEDBACK_MAX_LENGTH,
  sanitizeFeedback,
  submitFeedback,
} from './feedback.js';

function jsonResponse(data: any, ok = true, status = 200) {
  return { ok, status, json: async () => data };
}

describe('sanitizeFeedback', () => {
  it('trims whitespace and cuts to the max length', () => {
    expect(sanitizeFeedback('  想要新机体  ')).toBe('想要新机体');
    expect(sanitizeFeedback('a'.repeat(400))).toBe('a'.repeat(FEEDBACK_MAX_LENGTH));
  });

  it('returns empty string for non-strings and blanks', () => {
    expect(sanitizeFeedback(null)).toBe('');
    expect(sanitizeFeedback(42)).toBe('');
    expect(sanitizeFeedback('   ')).toBe('');
  });
});

describe('submitFeedback', () => {
  it('posts the sanitized payload and returns ok', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ ok: true })) as any;
    const result = await submitFeedback({ text: ' 加个二周目吧 ', fetchFn });
    expect(result).toEqual({ ok: true });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe(FEEDBACK_API);
    expect(JSON.parse(init.body)).toEqual({ game: FEEDBACK_GAME, text: '加个二周目吧' });
  });

  it('rejects empty feedback before any network call', async () => {
    const fetchFn = vi.fn() as any;
    await expect(submitFeedback({ text: '   ', fetchFn })).rejects.toThrow('invalid-feedback');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('throws when the endpoint answers with an error or ok=false', async () => {
    await expect(submitFeedback({
      text: '反馈内容',
      fetchFn: vi.fn(async () => jsonResponse({}, false, 503)) as any,
    })).rejects.toThrow('feedback http 503');
    await expect(submitFeedback({
      text: '反馈内容',
      fetchFn: vi.fn(async () => jsonResponse({ ok: false })) as any,
    })).rejects.toThrow('feedback-rejected');
  });
});
