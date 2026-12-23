// @ts-expect-error - node: builtins are not in the tsconfig `types` list (vite/client only)
import { existsSync } from 'node:fs';
// @ts-expect-error - node: builtins are not in the tsconfig `types` list (vite/client only)
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BOSS_KINDS, PLAYER_VARIANTS } from '../models/ships.js';
import { CHAPTER_INTRO_BRIEF, CHAPTERS } from './chapters.js';
import {
  ASSAULT,
  BOSS_TAUNTS,
  CHAPTER_COMMS,
  COMPANION_BOSS_LINES,
  COMPANION_VOICE_PACKS,
  ENDING,
  EPILOGUE,
  getEnding,
  PROLOGUE,
} from './story-data.js';

describe('Story finale', () => {
  it('shows the same admiral as the first boss encounter', () => {
    const admiral = BOSS_KINDS[0];
    const line = ENDING.beats.find((beat) => beat.name === admiral.persona);
    expect(line?.portrait).toEqual(admiral.portrait);
  });

  it.each(['assault', 'repair', 'salvage'] as const)('uses the active %s name and portrait', (mode) => {
    const pack = COMPANION_VOICE_PACKS[mode];
    const line = getEnding(mode).beats.find((beat) => beat.name === pack.name);
    expect(line?.portrait).toEqual(pack.portrait);
    expect(line?.text.trim()).toBeTruthy();
  });
});

it('resolves every campaign portrait to current art, including alternate endings', () => {
  const cast = [
    ...BOSS_KINDS.map(boss => boss.portrait),
    ...PLAYER_VARIANTS.map(ship => ship.persona.portrait),
    ...Object.values(COMPANION_VOICE_PACKS).map(pack => pack.portrait),
    PROLOGUE.portrait,
  ];
  const current = new Set<string>();
  for (const portrait of cast) {
    for (const mood of ['neutral', 'smile', 'serious', 'battle'] as const) {
      const path = portrait[mood];
      if (!path) throw new Error(`Missing ${mood} portrait`);
      expect(path).toMatch(/^\/avatars\/.+\.webp$/);
      expect(existsSync(fileURLToPath(new URL(`../../public${path}`, import.meta.url))), path).toBe(true);
      current.add(path);
    }
  }
  const scenes = [PROLOGUE, getEnding('assault'), getEnding('repair'), getEnding('salvage')];
  for (const scene of scenes) {
    for (const beat of scene.beats) {
      for (const path of Object.values(beat.portrait ?? scene.portrait)) {
        expect(current.has(path), path).toBe(true);
      }
    }
  }
});

describe('ASSAULT portrait is wired', () => {
  // 立绘只有四种表情（portrait map），与台词分组 key 不同。
  const PORTRAIT_MOODS = ['neutral', 'smile', 'serious', 'battle'] as const;
  // 台词按情境分组：四种表情立绘 + 两个事件钩子分组（kill/playerHit）。
  const LINE_GROUPS = ['neutral', 'smile', 'serious', 'battle', 'kill', 'playerHit'] as const;

  it('exposes a 4-expression portrait map under /avatars/', () => {
    expect(ASSAULT.portrait).toBeTypeOf('object');
    for (const m of PORTRAIT_MOODS) {
      expect((ASSAULT.portrait as any)[m]).toMatch(/^\/avatars\/.+\.webp$/);
    }
  });

  it('keeps the preset personalities distinct while sharing the XINGYU identity', () => {
    expect(COMPANION_VOICE_PACKS.assault.name).toContain('星羽');
    expect(COMPANION_VOICE_PACKS.repair.name).toContain('星语');
    expect(COMPANION_VOICE_PACKS.salvage.name).toContain('星雨');
    expect(COMPANION_VOICE_PACKS.assault.name).toContain('XINGYU');
    expect(COMPANION_VOICE_PACKS.repair.lines.neutral[0]).toContain('温室');
    expect(COMPANION_VOICE_PACKS.salvage.lines.neutral[0]).toBe('星雨在线。');
  });

  it('uses four dedicated close portrait assets for every preset', () => {
    const urls: string[] = [];
    for (const [mode, pack] of Object.entries(COMPANION_VOICE_PACKS)) {
      for (const mood of PORTRAIT_MOODS) {
        const url = pack.portrait[mood];
        expect(url).toContain(`/companion-preset-${mode}-`);
        urls.push(url as string);
      }
    }
    expect(new Set(urls).size).toBe(12);
  });

  it('groups lines by mood and covers all moods', () => {
    expect(ASSAULT.lines).toBeTypeOf('object');
    for (const m of LINE_GROUPS) {
      expect(Array.isArray((ASSAULT.lines as any)[m]) && (ASSAULT.lines as any)[m].length > 0, `lines.${m}`).toBe(true);
    }
  });

  it('keeps every radio context varied', () => {
    for (const [personality, pack] of Object.entries(COMPANION_VOICE_PACKS)) {
      for (const mood of LINE_GROUPS) {
        expect(pack.lines[mood].length, `${personality}.lines.${mood}`).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('uses concise Chinese punctuation in player-facing story copy', () => {
    const copy = [
      PROLOGUE.text,
      ...PROLOGUE.beats.map((beat) => beat.text),
      EPILOGUE.text,
      ENDING.text,
      ...ENDING.beats.map((beat) => beat.text),
      ...CHAPTER_INTRO_BRIEF,
      ...CHAPTERS.map((ch) => `${ch.title} ${ch.blurb}`),
      ...Object.values(ASSAULT.lines).flat(),
      ...Object.values(BOSS_TAUNTS).flat(),
      ...Object.values(COMPANION_BOSS_LINES).flat(),
      ...Object.values(COMPANION_VOICE_PACKS).flatMap((pack) => Object.values(pack.lines).flat()),
      ...Object.values(COMPANION_VOICE_PACKS).flatMap((pack) => Object.values(pack.bossLines).flat()),
      ...Object.values(CHAPTER_COMMS).map((comm) => comm.text),
    ].join('\n');

    expect(copy).not.toMatch(/[“”；]|——/);
    expect(copy).not.toMatch(/不是[^。！？\n]*而是/);
  });

  it('indexes boss-specific companion lines by boss kind', () => {
    expect(COMPANION_BOSS_LINES).toBeTypeOf('object');
    // 每种 Boss（按 BOSS_KINDS 数量）各有一组非空专属台词
    for (let kind = 0; kind < BOSS_KINDS.length; kind++) {
      const group = (COMPANION_BOSS_LINES as Record<number, string[]>)[kind];
      expect(Array.isArray(group) && group.length > 0, `COMPANION_BOSS_LINES[${kind}]`).toBe(true);
    }
    // BOSS_TAUNTS 也覆盖全部 Boss
    for (let kind = 0; kind < BOSS_KINDS.length; kind++) {
      const group = (BOSS_TAUNTS as Record<number, string[]>)[kind];
      expect(Array.isArray(group) && group.length > 0, `BOSS_TAUNTS[${kind}]`).toBe(true);
    }
    for (const [personality, pack] of Object.entries(COMPANION_VOICE_PACKS)) {
      for (let kind = 0; kind < BOSS_KINDS.length; kind++) {
        const group = pack.bossLines[kind];
        expect(Array.isArray(group) && group.length > 0, `${personality}.bossLines[${kind}]`).toBe(true);
      }
    }
  });
});
