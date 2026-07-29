// Player-facing settings. Mirrors the runtime shape produced by
// settings.js `defaultSettings` / `normalizeSettings`. Imported by modules
// that read/writer persisted settings so theme/quality typos fail at build.

export type QualityLevel = 'high' | 'low';
export type ThemeLevel = 'dark' | 'light';
export type WingmanPersonality = 'sweet' | 'classic';

export interface Settings {
  /** Touch steering sensitivity, clamped to [0.5, 2]. */
  sensitivity: number;
  /** Touch mode: hold to keep firing. */
  alwaysFire: boolean;
  quality: QualityLevel;
  theme: ThemeLevel;
  /** Starwing radio voice: energetic sweetheart by default, or the original dry wit. */
  wingmanPersonality: WingmanPersonality;
}
