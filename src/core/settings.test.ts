import { describe, expect, it } from 'vitest';
import {
  BLACK_HOLE_JET_INTENSITY_DEFAULT,
  COMPANION_MODE_DEFAULT,
  clampEffectIntensity,
  clampSensitivity,
  clampTouchButtonOpacity,
  clampTouchButtonScale,
  defaultSettings,
  detectDefaultQuality,
  loadSettings,
  normalizeSettings,
  qualityProfile,
  SENSITIVITY_MAX,
  SENSITIVITY_MIN,
  SETTINGS_KEY,
  SUN_GLARE_INTENSITY_DEFAULT,
  saveSettings,
} from './settings';

function createStorage(initial = {}): any {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => (values.has(key) ? values.get(key) : null),
    setItem: (key: string, value: string) => values.set(key, String(value)),
    values,
  } as any;
}

describe('detectDefaultQuality', () => {
  it('defaults both touch and desktop devices to ultra quality', () => {
    expect(detectDefaultQuality({ coarsePointer: true })).toBe('ultra');
    expect(detectDefaultQuality({ coarsePointer: false })).toBe('ultra');
    expect(detectDefaultQuality()).toBe('ultra');
  });
});

describe('defaultSettings', () => {
  it('produces 1x sensitivity, always-fire off and the given quality', () => {
    expect(defaultSettings('low')).toEqual({
      sensitivity: 1,
      alwaysFire: false,
      touchHand: 'right',
      touchButtonScale: 1,
      touchButtonOpacity: 1,
      quality: 'low',
      theme: 'dark',
      companionMode: 'assault',
      effects: {
        sunGlare: true,
        sunGlareIntensity: SUN_GLARE_INTENSITY_DEFAULT,
        saturnLighting: true,
        blackHoleJet: true,
        blackHoleJetIntensity: BLACK_HOLE_JET_INTENSITY_DEFAULT,
        bloom: qualityProfile('low').bloomEnabled,
      },
    });
  });

  it('accepts the ultra tier as a first-class quality level', () => {
    expect(defaultSettings('ultra').quality).toBe('ultra');
  });

  it('falls back to ultra for unknown quality values', () => {
    expect(defaultSettings('extreme' as any).quality).toBe('ultra');
  });
});

describe('clampSensitivity', () => {
  it('clamps into the 0.5x..2x range', () => {
    expect(clampSensitivity(0.1)).toBe(SENSITIVITY_MIN);
    expect(clampSensitivity(9)).toBe(SENSITIVITY_MAX);
    expect(clampSensitivity(1.25)).toBe(1.25);
  });

  it('returns the default for non-numeric input', () => {
    expect(clampSensitivity('abc')).toBe(1);
    expect(clampSensitivity(NaN)).toBe(1);
    expect(clampSensitivity(undefined)).toBe(1);
  });
});

describe('touch presentation settings', () => {
  it('clamps scale and opacity into their supported ranges', () => {
    expect(clampTouchButtonScale(0.2)).toBe(0.85);
    expect(clampTouchButtonScale(2)).toBe(1.15);
    expect(clampTouchButtonScale('1.1')).toBe(1.1);
    expect(clampTouchButtonScale('nope')).toBe(1);
    expect(clampTouchButtonOpacity(0.1)).toBe(0.5);
    expect(clampTouchButtonOpacity(2)).toBe(1);
    expect(clampTouchButtonOpacity('0.7')).toBe(0.7);
    expect(clampTouchButtonOpacity(undefined)).toBe(1);
  });
});

describe('normalizeSettings', () => {
  it('coerces partial and malformed objects', () => {
    expect(normalizeSettings({ sensitivity: '1.5', alwaysFire: 1, quality: 'low' }))
      .toEqual({
        sensitivity: 1.5,
        alwaysFire: true,
        touchHand: 'right',
        touchButtonScale: 1,
        touchButtonOpacity: 1,
        quality: 'low',
        theme: 'dark',
        companionMode: COMPANION_MODE_DEFAULT,
        effects: {
          sunGlare: true,
          sunGlareIntensity: SUN_GLARE_INTENSITY_DEFAULT,
          saturnLighting: true,
          blackHoleJet: true,
          blackHoleJetIntensity: BLACK_HOLE_JET_INTENSITY_DEFAULT,
          bloom: qualityProfile('low').bloomEnabled,
        },
      });
    expect(normalizeSettings(null)).toEqual(defaultSettings());
    expect(normalizeSettings({ quality: 'ultra' }).quality).toBe('ultra');
    expect(normalizeSettings({ quality: 'extreme' }).quality).toBe('ultra');
    expect(normalizeSettings({ companionMode: 'repair' }).companionMode).toBe('repair');
    expect(normalizeSettings({ companionMode: 'unknown' }).companionMode).toBe('assault');
    expect(normalizeSettings({
      touchHand: 'left',
      touchButtonScale: 9,
      touchButtonOpacity: 0.2,
    })).toMatchObject({
      touchHand: 'left',
      touchButtonScale: 1.15,
      touchButtonOpacity: 0.5,
    });
    expect(normalizeSettings({ touchHand: 'up' }).touchHand).toBe('right');
  });

  it('migrates the old voice-only setting into the closest tactical mode', () => {
    expect(normalizeSettings({ companionPersonality: 'sweet' }).companionMode).toBe('assault');
    expect(normalizeSettings({ companionPersonality: 'classic' }).companionMode).toBe('salvage');
  });

  it('respects provided defaults for missing fields', () => {
    const defaults = defaultSettings('low');
    expect(normalizeSettings({}, defaults)).toEqual(defaults);
  });
});

describe('loadSettings / saveSettings', () => {
  it('round-trips through storage', () => {
    const storage = createStorage();
    saveSettings(storage, { sensitivity: 1.8, alwaysFire: true, quality: 'low' } as any);
    expect(loadSettings(storage)).toEqual({
      sensitivity: 1.8,
      alwaysFire: true,
      touchHand: 'right',
      touchButtonScale: 1,
      touchButtonOpacity: 1,
      quality: 'low',
      theme: 'dark',
      companionMode: 'assault',
      effects: {
        sunGlare: true,
        sunGlareIntensity: SUN_GLARE_INTENSITY_DEFAULT,
        saturnLighting: true,
        blackHoleJet: true,
        blackHoleJetIntensity: BLACK_HOLE_JET_INTENSITY_DEFAULT,
        bloom: false,
      },
    });
  });

  it('normalizes while saving', () => {
    const storage = createStorage();
    saveSettings(storage, { sensitivity: 99, quality: 'nope' } as any);
    expect(JSON.parse(storage.values.get(SETTINGS_KEY)))
      .toEqual({
        sensitivity: 2,
        alwaysFire: false,
        touchHand: 'right',
        touchButtonScale: 1,
        touchButtonOpacity: 1,
        quality: 'ultra',
        theme: 'dark',
        companionMode: 'assault',
        effects: {
          sunGlare: true,
          sunGlareIntensity: SUN_GLARE_INTENSITY_DEFAULT,
          saturnLighting: true,
          blackHoleJet: true,
          blackHoleJetIntensity: BLACK_HOLE_JET_INTENSITY_DEFAULT,
          bloom: true,
        },
      });
  });

  it('returns defaults when storage is empty, corrupted or throwing', () => {
    expect(loadSettings(createStorage(), defaultSettings('low'))).toEqual(defaultSettings('low'));
    expect(loadSettings(createStorage({ [SETTINGS_KEY]: '{oops' }))).toEqual(defaultSettings());
    const broken = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('denied'); },
    } as any;
    expect(loadSettings(broken)).toEqual(defaultSettings());
    expect(() => saveSettings(broken, defaultSettings())).not.toThrow();
  });
});

describe('visual effects (independent of quality)', () => {
  it('defaults sun glare + black-hole jet on, saturn lighting on', () => {
    const fx = defaultSettings('high').effects;
    expect(fx.sunGlare).toBe(true);
    expect(fx.saturnLighting).toBe(true);
    expect(fx.blackHoleJet).toBe(true);
    expect(fx.bloom).toBe(true); // saved preference for dark ultra
    expect(fx.sunGlareIntensity).toBe(SUN_GLARE_INTENSITY_DEFAULT);
    expect(fx.blackHoleJetIntensity).toBe(BLACK_HOLE_JET_INTENSITY_DEFAULT);
  });

  it('preserves an explicit display choice across loads', () => {
    const saved = { quality: 'high', effects: { saturnLighting: false, bloom: false } };
    expect(loadSettings(createStorage({ [SETTINGS_KEY]: JSON.stringify(saved) }))).toMatchObject(saved);
  });

  it('bloom follows the quality tier default', () => {
    expect(defaultSettings('low').effects.bloom).toBe(false);
    expect(defaultSettings('ultra').effects.bloom).toBe(true);
  });

  it('merges a partial effects object, falling back to defaults', () => {
    const merged = normalizeSettings({ effects: { sunGlare: false, bloom: true } }).effects;
    expect(merged.sunGlare).toBe(false);
    expect(merged.bloom).toBe(true);
    // untouched fields keep their defaults
    expect(merged.saturnLighting).toBe(true);
    expect(merged.blackHoleJet).toBe(true);
    expect(merged.sunGlareIntensity).toBe(SUN_GLARE_INTENSITY_DEFAULT);
  });

  it('tolerates a missing or malformed effects block', () => {
    expect(normalizeSettings({}).effects).toEqual(defaultSettings().effects);
    expect(normalizeSettings({ effects: 'nope' }).effects).toEqual(defaultSettings().effects);
  });

  it('clamps effect intensities into [0, 1]', () => {
    expect(clampEffectIntensity(-1)).toBe(0);
    expect(clampEffectIntensity(9)).toBe(1);
    expect(clampEffectIntensity('0.4')).toBe(0.4);
    expect(clampEffectIntensity('bad')).toBe(1); // non-numeric -> default
    expect(clampEffectIntensity(undefined)).toBe(1);
  });
});

describe('qualityProfile', () => {
  it('low quality caps pixel ratio and disables bloom', () => {
    expect(qualityProfile('low')).toEqual({ pixelRatioCap: 1, bloomEnabled: false });
  });

  it('high quality keeps its supersampling cap and saved bloom preference', () => {
    expect(qualityProfile('high')).toEqual({ pixelRatioCap: 1.5, bloomEnabled: true });
  });

  it('ultra quality allows 2x supersampling and bloom', () => {
    expect(qualityProfile('ultra')).toEqual({ pixelRatioCap: 2, bloomEnabled: true });
  });
});
