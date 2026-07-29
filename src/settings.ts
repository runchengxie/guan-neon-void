// Player-facing settings: touch steering sensitivity, touch always-fire and
// render quality. Pure logic only - persistence, clamping and quality
// profiles - so the module stays unit-testable without a DOM or renderer.

import type { QualityLevel, Settings, ThemeLevel, WingmanMode } from './types/settings';
import { isWingmanMode, WINGMAN_MODE_ORDER } from './wingman-modes.js';

type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
} | null | undefined;

export const SETTINGS_KEY = 'neonvoid.settings';

export const SENSITIVITY_MIN = 0.5;
export const SENSITIVITY_MAX = 2;
export const SENSITIVITY_DEFAULT = 1;

export const QUALITY_LEVELS = ['high', 'low'];

export const THEME_LEVELS = ['dark', 'light'];
export const THEME_DEFAULT = 'dark';

export const WINGMAN_MODES = WINGMAN_MODE_ORDER;
export const WINGMAN_MODE_DEFAULT: WingmanMode = 'assault';

// Coarse-pointer (touch) devices default to low quality: phone GPUs struggle
// with MSAA + bloom at native pixel ratio.
export function detectDefaultQuality({ coarsePointer = false }: { coarsePointer?: boolean } = {}): QualityLevel {
  return coarsePointer ? 'low' : 'high';
}

export function defaultSettings(quality: QualityLevel = 'high', theme: ThemeLevel = THEME_DEFAULT): Settings {
  return {
    sensitivity: SENSITIVITY_DEFAULT,
    alwaysFire: false,
    quality: QUALITY_LEVELS.includes(quality) ? quality : 'high',
    theme: THEME_LEVELS.includes(theme) ? theme : THEME_DEFAULT,
    wingmanMode: WINGMAN_MODE_DEFAULT,
  };
}

export function clampSensitivity(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return SENSITIVITY_DEFAULT;
  return Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, n));
}

// Coerce anything (stored JSON, UI input) into a valid settings object.
export function normalizeSettings(raw: unknown, defaults: Settings = defaultSettings()): Settings {
  const src: Partial<Settings> & { wingmanPersonality?: unknown } =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Partial<Settings> & { wingmanPersonality?: unknown })
      : {};
  // v3 stored only a voice pack. Preserve the player's intent when migrating:
  // energetic -> assault, original dry wit -> salvage.
  const legacyMode: WingmanMode | null = src.wingmanPersonality === 'classic'
    ? 'salvage'
    : src.wingmanPersonality === 'sweet'
      ? 'assault'
      : null;
  return {
    sensitivity: 'sensitivity' in src ? clampSensitivity(src.sensitivity) : defaults.sensitivity,
    alwaysFire: 'alwaysFire' in src ? Boolean(src.alwaysFire) : defaults.alwaysFire,
    quality:
      typeof src.quality === 'string' && (QUALITY_LEVELS as string[]).includes(src.quality)
        ? (src.quality as QualityLevel)
        : defaults.quality,
    theme:
      typeof src.theme === 'string' && (THEME_LEVELS as string[]).includes(src.theme)
        ? (src.theme as ThemeLevel)
        : defaults.theme,
    wingmanMode: isWingmanMode(src.wingmanMode) ? src.wingmanMode : legacyMode ?? defaults.wingmanMode,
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
// 1, drops MSAA and disables bloom entirely.
export function qualityProfile(quality: QualityLevel): { pixelRatioCap: number; msaaSamples: number; bloomEnabled: boolean } {
  if (quality === 'low') {
    return { pixelRatioCap: 1, msaaSamples: 0, bloomEnabled: false };
  }
  return { pixelRatioCap: 1.5, msaaSamples: 4, bloomEnabled: true };
}
