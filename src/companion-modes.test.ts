import { describe, expect, it } from 'vitest';
import {
  companionConceptLabel,
  getCompanionModePresentation,
  normalizeCompanionIdentity,
  presentCompanionText,
} from './companion-identity.js';
import { COMPANION_MODE_ORDER, COMPANION_MODE_SPECS, nextCompanionMode } from './companion-modes.js';
import { COMPANION_PRESET_VOICE_PACKS } from './story-data.js';

describe('AI incarnation order', () => {
  it('cycles assault → repair → salvage → assault', () => {
    expect(COMPANION_MODE_ORDER).toEqual(['assault', 'repair', 'salvage']);
    expect(nextCompanionMode('assault')).toBe('repair');
    expect(nextCompanionMode('repair')).toBe('salvage');
    expect(nextCompanionMode('salvage')).toBe('assault');
  });

  it('keeps every incarnation in a forward escort formation', () => {
    for (const mode of COMPANION_MODE_ORDER) {
      const [x, y, z] = COMPANION_MODE_SPECS[mode].formation;
      expect(Math.abs(x)).toBeLessThanOrEqual(16);
      expect(y).toBeGreaterThan(0);
      expect(z).toBeLessThanOrEqual(-12);
    }
    expect(COMPANION_MODE_SPECS.salvage.formation).toEqual([14, 3, -14]);
  });
});

describe('companion identity concepts', () => {
  it('uses the same-XINGYU preset presentation by default', () => {
    expect(normalizeCompanionIdentity(undefined)).toBe('presets');
    expect(getCompanionModePresentation('repair').persona).toBe('星语');
    expect(companionConceptLabel('presets')).toBe('XINGYU 预设');
  });

  it('keeps the previous incarnation presentation available', () => {
    expect(normalizeCompanionIdentity('incarnations')).toBe('incarnations');
    expect(getCompanionModePresentation('repair', 'incarnations').persona).toBe('月澜');
    expect(companionConceptLabel('incarnations')).toBe('AI 战术化身');
  });

  it('presents one XINGYU identity through three written mode aliases', () => {
    const aliases = COMPANION_MODE_ORDER.map((mode) => getCompanionModePresentation(mode, 'presets'));
    expect(aliases.map(({ persona }) => persona)).toEqual(['星羽', '星语', '星雨']);
    expect(aliases.every(({ nameplate }) => nameplate.startsWith('XINGYU · '))).toBe(true);
    expect(companionConceptLabel('presets')).toBe('XINGYU 预设');
  });

  it('uses the matching smile portrait everywhere each preset is presented', () => {
    for (const mode of COMPANION_MODE_ORDER) {
      expect(getCompanionModePresentation(mode, 'presets').portrait)
        .toBe(COMPANION_PRESET_VOICE_PACKS[mode].portrait.smile);
    }
  });

  it('relabels old incarnation copy without flattening its personality', () => {
    expect(presentCompanionText('月澜接管修复化身。露可待命。', 'presets'))
      .toBe('星语接管语型修复预设。星雨待命。');
    expect(presentCompanionText('月澜接管修复化身。露可待命。', 'incarnations'))
      .toBe('月澜接管修复化身。露可待命。');
  });
});
