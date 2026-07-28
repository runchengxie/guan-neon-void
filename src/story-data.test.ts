// @ts-expect-error - node: builtins are not in the tsconfig `types` list (vite/client only)
import { existsSync } from 'node:fs';
// @ts-expect-error - node: builtins are not in the tsconfig `types` list (vite/client only)
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { WINGMAN } from './story-data.js';

describe('WINGMAN portrait is wired', () => {
  // 立绘只有四种表情（portrait map），与台词分组 key 不同。
  const PORTRAIT_MOODS = ['neutral', 'smile', 'serious', 'battle'] as const;
  // 台词按情境分组：四种表情立绘 + 两个事件钩子分组（kill/playerHit）。
  const LINE_GROUPS = ['neutral', 'smile', 'serious', 'battle', 'kill', 'playerHit'] as const;

  it('exposes a 4-expression portrait map under /story/', () => {
    expect(WINGMAN.portrait).toBeTypeOf('object');
    for (const m of PORTRAIT_MOODS) {
      expect((WINGMAN.portrait as any)[m]).toMatch(/^\/story\/.+\.webp$/);
    }
  });

  it('every portrait asset exists on disk', () => {
    for (const m of PORTRAIT_MOODS) {
      const url = new URL(`../public/${(WINGMAN.portrait as any)[m]}`, import.meta.url);
      expect(existsSync(fileURLToPath(url))).toBe(true);
    }
  });

  it('groups lines by mood and covers all moods', () => {
    expect(WINGMAN.lines).toBeTypeOf('object');
    for (const m of LINE_GROUPS) {
      expect(Array.isArray((WINGMAN.lines as any)[m]) && (WINGMAN.lines as any)[m].length > 0, `lines.${m}`).toBe(true);
    }
  });
});
