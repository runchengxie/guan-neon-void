// Player-facing settings: touch steering sensitivity, touch always-fire and
// render quality. Pure logic only - persistence, clamping and quality
// profiles - so the module stays unit-testable without a DOM or renderer.

export const SETTINGS_KEY = 'neonvoid.settings';

export const SENSITIVITY_MIN = 0.5;
export const SENSITIVITY_MAX = 2;
export const SENSITIVITY_DEFAULT = 1;

export const QUALITY_LEVELS = ['high', 'low'];

export const THEME_LEVELS = ['dark', 'light'];
export const THEME_DEFAULT = 'dark';

// Coarse-pointer (touch) devices default to low quality: phone GPUs struggle
// with MSAA + bloom at native pixel ratio.
export function detectDefaultQuality({ coarsePointer = false } = {}) {
  return coarsePointer ? 'low' : 'high';
}

export function defaultSettings(quality = 'high', theme = THEME_DEFAULT) {
  return {
    sensitivity: SENSITIVITY_DEFAULT,
    alwaysFire: false,
    quality: QUALITY_LEVELS.includes(quality) ? quality : 'high',
    theme: THEME_LEVELS.includes(theme) ? theme : THEME_DEFAULT,
  };
}

export function clampSensitivity(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return SENSITIVITY_DEFAULT;
  return Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, n));
}

// Coerce anything (stored JSON, UI input) into a valid settings object.
export function normalizeSettings(raw, defaults = defaultSettings()) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    sensitivity: 'sensitivity' in src ? clampSensitivity(src.sensitivity) : defaults.sensitivity,
    alwaysFire: 'alwaysFire' in src ? Boolean(src.alwaysFire) : defaults.alwaysFire,
    quality: QUALITY_LEVELS.includes(src.quality) ? src.quality : defaults.quality,
    theme: THEME_LEVELS.includes(src.theme) ? src.theme : defaults.theme,
  };
}

export function loadSettings(storage, defaults = defaultSettings()) {
  try {
    const raw = storage?.getItem(SETTINGS_KEY);
    if (!raw) return { ...defaults };
    return normalizeSettings(JSON.parse(raw), defaults);
  } catch {
    // storage unavailable or corrupted JSON - fall back to defaults
    return { ...defaults };
  }
}

export function saveSettings(storage, settings) {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(normalizeSettings(settings)));
  } catch {
    // storage unavailable - settings simply won't persist
  }
}

// Renderer parameters for each quality level. Low quality caps pixel ratio at
// 1, drops MSAA and disables bloom entirely.
export function qualityProfile(quality) {
  if (quality === 'low') {
    return { pixelRatioCap: 1, msaaSamples: 0, bloomEnabled: false };
  }
  return { pixelRatioCap: 1.5, msaaSamples: 4, bloomEnabled: true };
}
