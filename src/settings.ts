// Player-facing settings: touch steering sensitivity, touch always-fire and
// render quality. Pure logic only - persistence, clamping and quality
// profiles - so the module stays unit-testable without a DOM or renderer.

import { COMPANION_MODE_ORDER, isCompanionMode } from './companion-modes.js';
import type {
  CompanionMode,
  QualityLevel,
  Settings,
  ThemeLevel,
  TouchHand,
  VisualEffects,
} from './types/settings';

type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
} | null | undefined;

export const SETTINGS_KEY = 'neonvoid.settings';

export const SENSITIVITY_MIN = 0.5;
export const SENSITIVITY_MAX = 2;
export const SENSITIVITY_DEFAULT = 1;

export const TOUCH_HANDS: TouchHand[] = ['right', 'left'];
export const TOUCH_HAND_DEFAULT: TouchHand = 'right';
export const TOUCH_BUTTON_SCALE_MIN = 0.85;
export const TOUCH_BUTTON_SCALE_MAX = 1.15;
export const TOUCH_BUTTON_SCALE_DEFAULT = 1;
export const TOUCH_BUTTON_OPACITY_MIN = 0.5;
export const TOUCH_BUTTON_OPACITY_MAX = 1;
export const TOUCH_BUTTON_OPACITY_DEFAULT = 1;

// Per-effect visual intensities, clamped to [0, 1]. Sun glare defaults lower
// than 1 because the old always-on glare read as over-exposed (the low-quality
// sun looked more "real"); black-hole jet ships at full strength.
export const EFFECT_INTENSITY_MIN = 0;
export const EFFECT_INTENSITY_MAX = 1;
export const EFFECT_INTENSITY_DEFAULT = 1;
export const SUN_GLARE_INTENSITY_DEFAULT = 0.5;
export const BLACK_HOLE_JET_INTENSITY_DEFAULT = 1;

export const QUALITY_LEVELS = ['ultra', 'high', 'low'];

export const THEME_LEVELS = ['dark', 'light'];
export const THEME_DEFAULT = 'dark';

export const COMPANION_MODES = COMPANION_MODE_ORDER;
export const COMPANION_MODE_DEFAULT: CompanionMode = 'assault';

// Start every new installation at the intended visual quality. Runtime frame
// sampling can recommend low quality later when a device genuinely struggles,
// instead of treating every touch screen as weak hardware up front.
export function detectDefaultQuality(
  _device: { coarsePointer?: boolean } = {},
): QualityLevel {
  return 'high';
}

export function defaultSettings(quality: QualityLevel = 'high', theme: ThemeLevel = THEME_DEFAULT): Settings {
  return {
    sensitivity: SENSITIVITY_DEFAULT,
    alwaysFire: false,
    touchHand: TOUCH_HAND_DEFAULT,
    touchButtonScale: TOUCH_BUTTON_SCALE_DEFAULT,
    touchButtonOpacity: TOUCH_BUTTON_OPACITY_DEFAULT,
    quality: QUALITY_LEVELS.includes(quality) ? quality : 'high',
    theme: THEME_LEVELS.includes(theme) ? theme : THEME_DEFAULT,
    companionMode: COMPANION_MODE_DEFAULT,
    effects: {
      sunGlare: true,
      sunGlareIntensity: SUN_GLARE_INTENSITY_DEFAULT,
      saturnLighting: false,
      blackHoleJet: true,
      blackHoleJetIntensity: BLACK_HOLE_JET_INTENSITY_DEFAULT,
      bloom: qualityProfile(quality).bloomEnabled,
    },
  };
}

export function clampSensitivity(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return SENSITIVITY_DEFAULT;
  return Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, n));
}

function clampNumeric(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function clampTouchButtonScale(value: unknown): number {
  return clampNumeric(
    value,
    TOUCH_BUTTON_SCALE_MIN,
    TOUCH_BUTTON_SCALE_MAX,
    TOUCH_BUTTON_SCALE_DEFAULT,
  );
}

export function clampTouchButtonOpacity(value: unknown): number {
  return clampNumeric(
    value,
    TOUCH_BUTTON_OPACITY_MIN,
    TOUCH_BUTTON_OPACITY_MAX,
    TOUCH_BUTTON_OPACITY_DEFAULT,
  );
}

export function clampEffectIntensity(value: unknown): number {
  return clampNumeric(value, EFFECT_INTENSITY_MIN, EFFECT_INTENSITY_MAX, EFFECT_INTENSITY_DEFAULT);
}

// Coerce anything (stored JSON, UI input) into a valid settings object.
// v3 stored only a voice pack. Map it onto the closest tactical mode so the
// player's intent survives migration: energetic -> assault, original dry wit
// -> salvage.
function legacyCompanionMode(src: { companionPersonality?: unknown }): CompanionMode | null {
  if (src.companionPersonality === 'classic') return 'salvage';
  if (src.companionPersonality === 'sweet') return 'assault';
  return null;
}

// Merge a stored effects block onto defaults. Bloom is a capability of the
// quality tier (it lives inside the composer), so an unspecified bloom follows
// the resolved tier — low quality defaults the toggle off — while an explicit
// choice still overrides. The other effects are independent of quality.
function normalizeEffects(
  effSrc: Record<string, unknown>,
  defaults: VisualEffects,
  quality: QualityLevel,
): VisualEffects {
  return {
    sunGlare: 'sunGlare' in effSrc ? Boolean(effSrc.sunGlare) : defaults.sunGlare,
    sunGlareIntensity: 'sunGlareIntensity' in effSrc ? clampEffectIntensity(effSrc.sunGlareIntensity) : defaults.sunGlareIntensity,
    saturnLighting: 'saturnLighting' in effSrc ? Boolean(effSrc.saturnLighting) : defaults.saturnLighting,
    blackHoleJet: 'blackHoleJet' in effSrc ? Boolean(effSrc.blackHoleJet) : defaults.blackHoleJet,
    blackHoleJetIntensity: 'blackHoleJetIntensity' in effSrc ? clampEffectIntensity(effSrc.blackHoleJetIntensity) : defaults.blackHoleJetIntensity,
    bloom: 'bloom' in effSrc ? Boolean(effSrc.bloom) : qualityProfile(quality).bloomEnabled,
  };
}

export function normalizeSettings(raw: unknown, defaults: Settings = defaultSettings()): Settings {
  const src: Partial<Settings> & { companionPersonality?: unknown } =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Partial<Settings> & { companionPersonality?: unknown })
      : {};
  const legacyMode = legacyCompanionMode(src);
  const effSrc: Record<string, unknown> = src.effects && typeof src.effects === 'object'
    ? (src.effects as unknown as Record<string, unknown>)
    : {};
  const quality: QualityLevel =
    typeof src.quality === 'string' && (QUALITY_LEVELS as string[]).includes(src.quality)
      ? (src.quality as QualityLevel)
      : defaults.quality;
  const effects = normalizeEffects(effSrc, defaults.effects, quality);

  return {
    sensitivity: 'sensitivity' in src ? clampSensitivity(src.sensitivity) : defaults.sensitivity,
    alwaysFire: 'alwaysFire' in src ? Boolean(src.alwaysFire) : defaults.alwaysFire,
    touchHand:
      typeof src.touchHand === 'string' && TOUCH_HANDS.includes(src.touchHand as TouchHand)
        ? src.touchHand as TouchHand
        : defaults.touchHand,
    touchButtonScale:
      'touchButtonScale' in src
        ? clampTouchButtonScale(src.touchButtonScale)
        : defaults.touchButtonScale,
    touchButtonOpacity:
      'touchButtonOpacity' in src
        ? clampTouchButtonOpacity(src.touchButtonOpacity)
        : defaults.touchButtonOpacity,
    quality,
    theme:
      typeof src.theme === 'string' && (THEME_LEVELS as string[]).includes(src.theme)
        ? (src.theme as ThemeLevel)
        : defaults.theme,
    companionMode: isCompanionMode(src.companionMode) ? src.companionMode : legacyMode ?? defaults.companionMode,
    effects,
  };
}

export function loadSettings(storage: KeyValueStore, defaults: Settings = defaultSettings()): Settings {
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    if (!raw) return { ...defaults };
    return normalizeSettings(JSON.parse(raw), defaults);
  } catch {
    // storage unavailable or corrupted JSON - fall back to defaults
    return { ...defaults };
  }
}

export function saveSettings(storage: KeyValueStore, settings: Settings): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(normalizeSettings(settings)));
  } catch {
    // storage unavailable - settings simply won't persist
  }
}

// Renderer parameters for each quality level. Low quality caps pixel ratio at
// 1, drops MSAA and disables bloom entirely. Ultra pushes pixel ratio and MSAA
// further for high-end desktops; the extra scene spectacle (enhanced black
// hole) is gated separately on hardware in environment.ts.
export function qualityProfile(quality: QualityLevel): { pixelRatioCap: number; msaaSamples: number; bloomEnabled: boolean } {
  if (quality === 'low') {
    return { pixelRatioCap: 1, msaaSamples: 0, bloomEnabled: false };
  }
  if (quality === 'ultra') {
    return { pixelRatioCap: 2, msaaSamples: 8, bloomEnabled: true };
  }
  return { pixelRatioCap: 1.5, msaaSamples: 4, bloomEnabled: true };
}
