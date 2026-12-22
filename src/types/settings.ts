// Player-facing settings. Mirrors the runtime shape produced by
// settings.js `defaultSettings` / `normalizeSettings`. Imported by modules
// that read/writer persisted settings so theme/quality typos fail at build.

export type QualityLevel = 'ultra' | 'high' | 'low';
export type ThemeLevel = 'dark' | 'light';
export type CompanionMode = 'assault' | 'repair' | 'salvage';
export type TouchHand = 'right' | 'left';

/** Per-effect visual toggles + intensities, independent of the coarse quality
 * tier. Quality controls the pixel ratio and available effects. These let a
 * player dial individual spectacle up or down. */
export interface VisualEffects {
  /** Lens glare that grows as the camera faces the sun (dark theme only). */
  sunGlare: boolean;
  /** Sun glare strength, clamped to [0, 1]. */
  sunGlareIntensity: number;
  /** Directional sun light that lights Saturn's near face + rings. */
  saturnLighting: boolean;
  /** Stylized black-hole polar jets. */
  blackHoleJet: boolean;
  /** Black-hole jet strength, clamped to [0, 1]. */
  blackHoleJetIntensity: number;
  /** Glow around bright objects on dark ultra. */
  bloom: boolean;
}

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
  /** Independent visual-effect switches + intensities. */
  effects: VisualEffects;
}
