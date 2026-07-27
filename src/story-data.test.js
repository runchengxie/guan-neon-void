import { describe, it, expect } from 'vitest';
import { WINGMAN } from './story-data.js';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

describe('WINGMAN portrait is wired', () => {
  // 立绘只有四种表情（portrait map），与台词分组 key 不同。
  const PORTRAIT_MOODS = ['neutral', 'smile', 'serious', 'battle'];
  // 台词按情境分组：四种表情立绘 + 两个事件钩子分组（kill/playerHit）。
  const LINE_GROUPS = ['neutral', 'smile', 'serious', 'battle', 'kill', 'playerHit'];

  it('exposes a 4-expression portrait map under /story/', () => {
    expect(WINGMAN.portrait).toBeTypeOf('object');
    for (const m of PORTRAIT_MOODS) {
      expect(WINGMAN.portrait[m]).toMatch(/^\/story\/.+\.svg$/, `portrait.${m}`);
    }
  });

  it('every portrait asset exists on disk', () => {
    for (const m of PORTRAIT_MOODS) {
      const url = new URL('../public' + WINGMAN.portrait[m], import.meta.url);
      expect(existsSync(fileURLToPath(url)), `missing ${m}`).toBe(true);
    }
  });

  it('groups lines by mood and covers all moods', () => {
    expect(WINGMAN.lines).toBeTypeOf('object');
    for (const m of LINE_GROUPS) {
      expect(Array.isArray(WINGMAN.lines[m]) && WINGMAN.lines[m].length > 0, `lines.${m}`).toBe(true);
    }
  });
});
