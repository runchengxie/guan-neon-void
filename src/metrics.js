
export class RuntimeMetrics {
  constructor({ enabled = false, logger = console } = {}) {
    this.enabled = enabled;
    this.logger = logger;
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
  }

  recordPoolMiss(pool) {
    if (!this.enabled) return;
    this.poolMisses[pool] = (this.poolMisses[pool] || 0) + 1;
  }

  recordSeparationChecks(count) {
    if (!this.enabled) return;
    this.separationChecks += count;
    this.peakSeparationChecks = Math.max(this.peakSeparationChecks, count);
  }

  frame(dt, ctx) {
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
