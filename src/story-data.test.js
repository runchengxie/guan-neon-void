import { describe, it, expect } from 'vitest';
import { WINGMAN } from './story-data.js';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

describe('WINGMAN portrait is wired', () => {
  const MOODS = ['neutral', 'smile', 'serious', 'battle'];

  it('exposes a 4-expression portrait map under /story/', () => {
    expect(WINGMAN.portrait).toBeTypeOf('object');
    for (const m of MOODS) {
      expect(WINGMAN.portrait[m]).toMatch(/^\/story\/.+\.svg$/, `portrait.${m}`);
    }
  });

  it('every portrait asset exists on disk', () => {
    for (const m of MOODS) {
      const url = new URL('../public' + WINGMAN.portrait[m], import.meta.url);
      expect(existsSync(fileURLToPath(url)), `missing ${m}`).toBe(true);
    }
  });

  it('groups lines by mood and covers all moods', () => {
    expect(WINGMAN.lines).toBeTypeOf('object');
    for (const m of MOODS) {
      expect(Array.isArray(WINGMAN.lines[m]) && WINGMAN.lines[m].length > 0, `lines.${m}`).toBe(true);
    }
  });
});
