import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalog } from '../tests/language.js';
import { type Catalog, installCatalog, type Locale, lines, locale, rememberLocale, selectLocale, t } from './i18n.js';

const english = catalog('en-US');
const chinese = catalog('zh-CN');

describe('language preference', () => {
  it('defaults to English and keeps existing pilots on Chinese until they choose', () => {
    expect(selectLocale(null, null)).toBe('en-US');
    const saved = new Map<string, string>();
    const storage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    };
    expect(selectLocale(null, storage)).toBe('en-US');
    saved.set('neonvoid.meta', '{}');
    expect(selectLocale(null, storage)).toBe('zh-CN');
    expect(rememberLocale('en-US', storage)).toBe(true);
    expect(selectLocale(null, storage)).toBe('en-US');
    expect(selectLocale('zh-CN', storage)).toBe('zh-CN');
    expect(selectLocale(null, storage)).toBe('en-US');
    expect(rememberLocale('zh-CN', storage)).toBe(true);
    expect(selectLocale(null, storage)).toBe('zh-CN');
    expect(selectLocale('en-US', storage)).toBe('en-US');
    expect(saved.get('neonvoid.meta')).toBe('{}');
  });

  it('uses English for unsupported query values and corrupt preferences', () => {
    expect(selectLocale('unknown', { getItem: () => 'zh-CN' })).toBe('en-US');
    expect(selectLocale(null, { getItem: () => 'unknown' })).toBe('en-US');
  });

  it('works without storage and reports failed writes', () => {
    const blocked = () => { throw new Error('Storage disabled'); };
    expect(selectLocale(null, { getItem: blocked })).toBe('en-US');
    expect(selectLocale('zh-CN', { getItem: blocked })).toBe('zh-CN');
    expect(rememberLocale('zh-CN', null)).toBe(false);
    expect(rememberLocale('en-US', { setItem: blocked })).toBe(false);
  });
});

describe('catalog lookup', () => {
  afterEach(() => installCatalog('zh-CN', english, chinese));

  it('falls back per key and discards overrides on the next install', () => {
    const base = { title: 'Home', hint: 'Help', replies: ['Ready', 'Go'], alerts: ['Low'] };
    const translated = { title: 'Base', replies: ['A', 'B'] };
    installCatalog('zh-CN', base, translated);
    expect(locale).toBe('zh-CN');
    expect(t('title')).toBe('Base');
    expect(t('hint')).toBe('Help');
    expect(lines('replies')).toEqual(['A', 'B']);
    expect(lines('alerts')).toEqual(['Low']);
    installCatalog('en-US', base, translated);
    expect(locale).toBe('en-US');
    expect(t('title')).toBe('Home');
    expect(lines('replies')).toEqual(['Ready', 'Go']);
  });

  it('keeps unknown or incorrectly typed lookups visible', () => {
    installCatalog('en-US', { title: 'Home', replies: ['Ready'] });
    expect(t('missing')).toBe('missing');
    expect(lines('missing')).toEqual(['missing']);
    expect(t('replies')).toBe('replies');
    expect(lines('title')).toEqual(['title']);
  });

  it('interpolates repeated and zero values literally, leaving absent slots intact', () => {
    installCatalog('en-US', { report: '{pilot} {n}/{n} {unknown} {constructor}' });
    expect(t('report')).toBe('{pilot} {n}/{n} {unknown} {constructor}');
    expect(t('report', { pilot: '$&{n}', n: 0 })).toBe('$&{n} 0/0 {unknown} {constructor}');
  });
});

const sections = import.meta.glob<Catalog>('./locales/*/*.json', { eager: true, import: 'default' });
const files = (language: Locale) => Object.keys(sections)
  .filter(path => path.startsWith(`./locales/${language}/`))
  .map(path => path.split('/').at(-1)!).sort();

function slots(text: string) {
  return (text.match(/\{\w+\}/g) ?? []).sort();
}

describe('shipped catalogs', () => {
  it('ships matching files with no keys shadowed by another section', () => {
    const names = files('en-US');
    expect(names.length).toBeGreaterThan(0);
    expect(files('zh-CN')).toEqual(names);
    const keys = names.flatMap(name => Object.keys(sections[`./locales/en-US/${name}`]));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each(files('en-US'))('matches keys, line counts and interpolation slots in %s', name => {
    const base = sections[`./locales/en-US/${name}`];
    const translation = sections[`./locales/zh-CN/${name}`];
    expect(Object.keys(translation).sort()).toEqual(Object.keys(base).sort());
    for (const [key, value] of Object.entries(base)) {
      const other = translation[key];
      expect(Array.isArray(other), key).toBe(Array.isArray(value));
      const source = [value].flat();
      const target = [other].flat();
      expect(source.length, key).toBeGreaterThan(0);
      expect(target.length, key).toBe(source.length);
      source.forEach((line, index) => {
        const label = `${key}[${index}]`;
        expect(line.trim(), label).not.toBe('');
        expect(target[index].trim(), label).not.toBe('');
        expect(slots(target[index]), label).toEqual(slots(line));
      });
    }
  });
});

// The game builds its tables at import time, after the catalog is installed.
async function loadGameData(language: Locale) {
  vi.resetModules();
  const i18n = await import('./i18n.js');
  i18n.installCatalog(language, english, chinese);
  const { CHAPTERS } = await import('./story/chapters.js');
  const { COMPANION_MODE_ORDER, COMPANION_MODE_SPECS } = await import('./companions/companion-modes.js');
  const { createWavePlan } = await import('./enemies/waves.js');
  return {
    titles: CHAPTERS.map(ch => ch.title),
    rules: {
      chapters: CHAPTERS.map(({ id, startWave, endWave, bossKind, course, isFinal }) => ({
        id, startWave, endWave, bossKind, course, isFinal,
        waves: Array.from({ length: endWave - startWave + 1 }, (_, i) => createWavePlan(startWave + i, () => 0.25)),
      })),
      presets: COMPANION_MODE_ORDER.map(mode => {
        const { formation, fireCooldown, damage, bulletSpeed, attacks, portrait } = COMPANION_MODE_SPECS[mode];
        return { mode, formation, fireCooldown, damage, bulletSpeed, attacks, portrait };
      }),
    },
  };
}

it('localizes chapter titles without changing routes, waves or wingmate capabilities', async () => {
  const en = await loadGameData('en-US');
  const zh = await loadGameData('zh-CN');
  expect(en.titles).not.toEqual(zh.titles);
  expect(en.rules).toEqual(zh.rules);
});
