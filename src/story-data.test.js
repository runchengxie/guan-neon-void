import { describe, it, expect } from 'vitest';
import { WINGMAN } from './story-data.js';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

describe('WINGMAN portrait is wired', () => {
  it('has a neutral portrait URL under /story/', () => {
    expect(WINGMAN.portrait).toBeTypeOf('object');
    expect(WINGMAN.portrait.neutral).toMatch(/^\/story\/.+\.svg$/);
  });

  it('the portrait asset actually exists on disk', () => {
    const url = new URL('../public' + WINGMAN.portrait.neutral, import.meta.url);
    expect(existsSync(fileURLToPath(url))).toBe(true);
  });
});
