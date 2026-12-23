import { t } from '../i18n.js';
import type { RuntimeContext } from '../types/runtime.js';

const QUALITY_HINT_WARMUP_SECONDS = 6;
const QUALITY_HINT_WINDOW_SECONDS = 5;
const QUALITY_HINT_MIN_FPS = 42;
const QUALITY_HINT_SLOW_FRAME_SECONDS = 1 / 30;
const QUALITY_HINT_SLOW_RATIO = 0.2;
const QUALITY_HINT_BAD_WINDOWS = 2;
const QUALITY_HINT_MAX_FRAME_SECONDS = 0.2;
// Confirm a sustained slowdown across two windows. A single long frame
// (shader compilation, resuming a tab) should not change resolution.
const POST_WARMUP_SECONDS = 0.5;
const POST_WINDOW_SECONDS = 0.75;
const POST_MIN_FPS = 50;

export class RuntimeMetrics {
  enabled: boolean;
  logger: Console;
  onAutoDownshift?: () => void;
  frames: number;
  elapsed: number;
  frameTimes: number[];
  maxFrameMs: number;
  poolMisses: Record<string, number>;
  separationChecks: number;
  peakSeparationChecks: number;
  maxima: { enemies: number; bullets: number; missiles: number; particles: number };
  nextLog: number;
  qualityWarmup: number;
  qualityWindowTime: number;
  qualityWindowFrames: number;
  qualitySlowFrames: number;
  qualityBadWindows: number;
  qualityHintShown: boolean;
  qualityOfferPending = false;
  offerFps = 0;
  private slowWindows = 0;
  private sampledQuality?: RuntimeContext['settings']['quality'];
  private sampledTheme?: RuntimeContext['settings']['theme'];

  constructor({
    enabled = false,
    logger = console,
    onAutoDownshift,
  }: {
    enabled?: boolean;
    logger?: Console;
    // The renderer owns the resolution floor, which can change on resize.
    onAutoDownshift?: () => void;
  } = {}) {
    this.enabled = enabled;
    this.logger = logger;
    this.onAutoDownshift = onAutoDownshift;
    this.frames = 0;
    this.elapsed = 0;
    this.frameTimes = [];
    this.maxFrameMs = 0;
    this.poolMisses = {};
    this.separationChecks = 0;
    this.peakSeparationChecks = 0;
    this.maxima = {
      enemies: 0,
      bullets: 0,
      missiles: 0,
      particles: 0,
    };
    this.nextLog = 10;
    this.qualityWarmup = 0;
    this.qualityWindowTime = 0;
    this.qualityWindowFrames = 0;
    this.qualitySlowFrames = 0;
    this.qualityBadWindows = 0;
    this.qualityHintShown = false;
  }

  recordPoolMiss(pool: string): void {
    if (!this.enabled) return;
    this.poolMisses[pool] = (this.poolMisses[pool] || 0) + 1;
  }

  recordSeparationChecks(count: number): void {
    if (!this.enabled) return;
    this.separationChecks += count;
    this.peakSeparationChecks = Math.max(this.peakSeparationChecks, count);
  }

  private resetQualitySampling(): void {
    this.qualityWindowTime = 0;
    this.qualityWindowFrames = 0;
    this.qualitySlowFrames = 0;
  }

  private resetQualitySession(): void {
    this.slowWindows = 0;
    this.qualityWarmup = 0;
    this.qualityBadWindows = 0;
    this.resetQualitySampling();
  }

  private canSampleQuality(ctx: RuntimeContext, fleet: boolean): boolean {
    const quality = ctx.settings?.quality;
    const theme = ctx.settings?.theme;
    if (this.sampledQuality !== quality || this.sampledTheme !== theme) {
      this.qualityOfferPending = false;
      this.sampledQuality = quality;
      this.sampledTheme = theme;
      this.qualityHintShown = false;
      this.resetQualitySession();
    }
    if (this.qualityHintShown && quality !== 'ultra' && theme !== 'light') return false;
    const visible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
    if ((!fleet && ctx.game?.state !== 'playing') || (quality === 'low' && theme !== 'light') || !visible) {
      this.resetQualitySession();
      return false;
    }
    return true;
  }

  updateQualityHint(dt: number, ctx: RuntimeContext, fleet = false): void {
    if (!this.canSampleQuality(ctx, fleet)) return;
    const post = ctx.settings.quality === 'ultra' || ctx.settings.theme === 'light';
    if (!Number.isFinite(dt) || dt <= 0) return;
    const sampleDt = Math.min(dt, QUALITY_HINT_MAX_FRAME_SECONDS);
    this.qualityWarmup += sampleDt;
    if (this.qualityWarmup < (post ? POST_WARMUP_SECONDS : QUALITY_HINT_WARMUP_SECONDS)) return;

    this.qualityWindowTime += sampleDt;
    this.qualityWindowFrames++;
    if (sampleDt >= QUALITY_HINT_SLOW_FRAME_SECONDS) this.qualitySlowFrames++;
    if (this.qualityWindowTime < (post ? POST_WINDOW_SECONDS : QUALITY_HINT_WINDOW_SECONDS)) return;

    const fps = this.qualityWindowFrames / this.qualityWindowTime;
    const slowRatio = this.qualitySlowFrames / Math.max(1, this.qualityWindowFrames);
    const struggling = fps < (post ? POST_MIN_FPS : QUALITY_HINT_MIN_FPS) || slowRatio >= QUALITY_HINT_SLOW_RATIO;
    this.qualityBadWindows = struggling ? this.qualityBadWindows + 1 : 0;
    this.slowWindows = struggling ? this.slowWindows + 1 : 0;
    this.resetQualitySampling();

    if (this.qualityBadWindows < QUALITY_HINT_BAD_WINDOWS) return;
    // Keep the temporary pixel budget separate from the saved quality tier.
    this.onAutoDownshift?.();
    this.qualityWarmup = 0;
    this.qualityBadWindows = 0;
    if (!post || this.slowWindows >= 6) this.offerQualityChange(ctx, fps, fleet);
  }

  private offerQualityChange(ctx: RuntimeContext, fps: number, fleet: boolean): void {
    if (this.qualityHintShown || ctx.settings.quality === 'low' || ctx.game.autoTest || ctx.story?.prologueActive) return;
    this.qualityHintShown = true;
    this.qualityOfferPending = true;
    this.offerFps = Math.round(fps);
    if (!fleet) ctx.hud?.banner?.(t('flight.lag'), t('flight.lagHelp'), 4.2);
  }

  frame(dt: number, ctx: RuntimeContext): void {
    this.updateQualityHint(dt, ctx);
    if (!this.enabled) return;
    const frameMs = dt * 1000;
    this.frames++;
    this.elapsed += dt;
    this.maxFrameMs = Math.max(this.maxFrameMs, frameMs);
    this.frameTimes.push(frameMs);
    if (this.frameTimes.length > 600) this.frameTimes.shift();
    this.maxima.enemies = Math.max(this.maxima.enemies, ctx.enemies.aliveCount());
    this.maxima.bullets = Math.max(this.maxima.bullets, ctx.proj.n);
    this.maxima.missiles = Math.max(
      this.maxima.missiles,
      ctx.proj.missiles.reduce((count, missile) => count + Number(missile.active), 0),
    );
    this.maxima.particles = Math.max(this.maxima.particles, ctx.fx.n);
    if (this.elapsed >= this.nextLog) {
      this.logger.info('[metrics]', this.snapshot());
      this.nextLog += 10;
    }
  }

  snapshot() {
    const ordered = [...this.frameTimes].sort((a, b) => a - b);
    const p95Index = Math.max(0, Math.ceil(ordered.length * 0.95) - 1);
    return {
      enabled: this.enabled,
      frames: this.frames,
      elapsed: this.elapsed,
      averageFrameMs: this.frames > 0 ? this.elapsed * 1000 / this.frames : 0,
      p95FrameMs: ordered[p95Index] || 0,
      maxFrameMs: this.maxFrameMs,
      poolMisses: { ...this.poolMisses },
      separationChecks: this.separationChecks,
      peakSeparationChecks: this.peakSeparationChecks,
      maxima: { ...this.maxima },
    };
  }
}
