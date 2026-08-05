// Player-facing settings. Mirrors the runtime shape produced by
// settings.js `defaultSettings` / `normalizeSettings`. Imported by modules
// that read/writer persisted settings so theme/quality typos fail at build.

export type QualityLevel = 'ultra' | 'high' | 'low';
export type ThemeLevel = 'dark' | 'light';
export type CompanionMode = 'assault' | 'repair' | 'salvage';
export type TouchHand = 'right' | 'left';

export interface Settings {
  /** Touch steering sensitivity, clamped to [0.5, 2]. */
  sensitivity: number;
  /** Touch mode: hold to keep firing. */
  alwaysFire: boolean;
  /** Thumb used for combat actions; the opposite thumb owns the steering stick. */
  touchHand: TouchHand;
  /** Touch action-button scale, clamped to [0.85, 1.15]. */
  touchButtonScale: number;
  /** Touch controls opacity, clamped to [0.5, 1]. */
  touchButtonOpacity: number;
  quality: QualityLevel;
  theme: ThemeLevel;
  /** Active AI tactical incarnation. Each mode changes ability, model and radio persona. */
  companionMode: CompanionMode;
}
