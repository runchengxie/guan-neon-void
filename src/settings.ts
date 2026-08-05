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

// Coerce anything (stored JSON, UI input) into a valid settings object.
export function normalizeSettings(raw: unknown, defaults: Settings = defaultSettings()): Settings {
  const src: Partial<Settings> & { companionPersonality?: unknown } =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Partial<Settings> & { companionPersonality?: unknown })
      : {};
  // v3 stored only a voice pack. Preserve the player's intent when migrating:
  // energetic -> assault, original dry wit -> salvage.
  const legacyMode: CompanionMode | null = src.companionPersonality === 'classic'
    ? 'salvage'
    : src.companionPersonality === 'sweet'
      ? 'assault'
      : null;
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
    quality:
      typeof src.quality === 'string' && (QUALITY_LEVELS as string[]).includes(src.quality)
        ? (src.quality as QualityLevel)
        : defaults.quality,
    theme:
      typeof src.theme === 'string' && (THEME_LEVELS as string[]).includes(src.theme)
        ? (src.theme as ThemeLevel)
        : defaults.theme,
    companionMode: isCompanionMode(src.companionMode) ? src.companionMode : legacyMode ?? defaults.companionMode,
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
// further for high-end desktops; the extra scene spectacle (Saturn, enhanced
// black hole) is gated separately on hardware in environment.ts.
export function qualityProfile(quality: QualityLevel): { pixelRatioCap: number; msaaSamples: number; bloomEnabled: boolean } {
  if (quality === 'low') {
    return { pixelRatioCap: 1, msaaSamples: 0, bloomEnabled: false };
  }
  if (quality === 'ultra') {
    return { pixelRatioCap: 2, msaaSamples: 8, bloomEnabled: true };
  }
  return { pixelRatioCap: 1.5, msaaSamples: 4, bloomEnabled: true };
}
