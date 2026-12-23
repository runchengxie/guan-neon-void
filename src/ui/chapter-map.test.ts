import { expect, it, vi } from 'vitest';
import { CHAPTERS } from '../story/chapters.js';
import { createChapterNotes } from './chapter-map.js';

it('remembers completed routes independently, without storing their text', () => {
  const saved = new Map<string, string>();
  const storage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => { saved.set(key, value); },
  };
  const book = createChapterNotes(storage);
  for (const ch of CHAPTERS) {
    expect(book.has(ch)).toBe(false);
    book.receive(ch);
    expect(createChapterNotes(storage).has(ch)).toBe(true);
  }
  expect(saved.size).toBe(6);
  expect(new Set(saved.values())).toEqual(new Set(['1']));
});

it('keeps a note for the current session when storage is unavailable', () => {
  const fail = vi.fn(() => { throw new Error('blocked'); });
  const book = createChapterNotes({ getItem: fail, setItem: fail });
  expect(book.has(CHAPTERS[0])).toBe(false);
  book.receive(CHAPTERS[0]);
  expect(book.has(CHAPTERS[0])).toBe(true);
  expect(book.has(CHAPTERS[1])).toBe(false);
});
