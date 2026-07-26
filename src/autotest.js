
import * as THREE from 'three';
import { clamp } from './utils.js';

export class AutotestController {
  /**
   * @param {any} ctx
   * @param {any} game
   * @param {object} [opts]
   * @param {boolean} [opts.enabled]
   * @param {number} [opts.startWave]
   * @param {any} [opts.globalObject]
   */
  constructor(ctx, game, {
    enabled = false,
    startWave = 0,
    globalObject = globalThis,
  } = {}) {
    this.ctx = ctx;
    this.game = game;
    this.enabled = enabled;
    this.startWave = startWave;
    this.elapsed = 0;
    this.wallStartedAt = performance.now();
    this.wallElapsed = 0;
    this.frames = 0;
    this.lastLog = -1;
    this.started = false;
    this.passed = false;
    this.failure = null;
    this.aimVector = new THREE.Vector3();

    if (!enabled) return;
    Object.defineProperty(ctx.input, 'locked', { configurable: true, get: () => true });
    globalObject.__NEON_VOID_TEST__ = {
      snapshot: () => this.snapshot(),
    };
  }

  tick(dt) {
    if (!this.enabled) return;
    this.elapsed += dt;
    this.wallElapsed = (performance.now() - this.wallStartedAt) / 1000;
    this.frames++;

    if (this.game.state === 'menu' && this.elapsed > 0.5) this.autoStart();
    if (this.game.state === 'playing') this.autoPilot();
    this.logProgress();
    this.evaluateOutcome();
  }

  autoStart() {
    this.game.start();
    if (this.startWave >= 1) {
      this.ctx.enemies.wave = this.startWave - 1;
      this.ctx.enemies.stateT = 0.5;
    }
    this.started = true;
    console.log('[autotest] started');
  }

  autoPilot() {
    this.ctx.input.buttons.add(0);
    const enemy = this.ctx.enemies.nearestTo(this.ctx.player.pos, 2000);
    if (enemy) {
      this.aimVector.copy(enemy.pos).applyMatrix4(this.ctx.camera.matrixWorldInverse);
      const yawError = Math.atan2(this.aimVector.x, -this.aimVector.z);
      const pitchError = Math.atan2(this.aimVector.y, -this.aimVector.z);
      this.ctx.input.dx += clamp(yawError, -1, 1) * 55;
      this.ctx.input.dy += clamp(-pitchError, -1, 1) * 55;
      const distance = enemy.pos.distanceTo(this.ctx.player.pos);
      if (distance > 120) this.ctx.input.keys.add('KeyW');
      else this.ctx.input.keys.delete('KeyW');
    }
    if (this.ctx.player.flareCd <= 0
      && this.ctx.proj.nearestHostileMissile(this.ctx.player.pos, 350)) {
      this.ctx.input.justKeys.add('KeyC');
      console.log('[autotest] flare deployed');
    }
  }

  logProgress() {
    const logTick = Math.floor(this.elapsed * 10);
    if (logTick % 20 === 0 && logTick !== this.lastLog) {
      this.lastLog = logTick;
      console.log(`[autotest] t=${this.elapsed.toFixed(1)} state=${this.game.state} wave=${this.ctx.enemies.wave} alive=${this.ctx.enemies.aliveCount()} bullets=${this.ctx.proj.n} particles=${this.ctx.fx.n} score=${Math.floor(this.game.score)} kills=${this.game.kills} hp=${Math.floor(this.ctx.player.hp)}`);
    }
  }

  evaluateOutcome() {
    if (!this.passed && this.wallElapsed >= 4 && this.started && this.frames >= 10
      && this.game.state !== 'menu' && this.ctx.enemies.wave >= Math.max(1, this.startWave)) {
      this.passed = true;
    }
    if (!this.passed && this.game.state === 'gameover' && this.wallElapsed < 4) {
      this.failure = 'gameover-before-smoke-test-completed';
    }
  }

  snapshot() {
    return {
      enabled: this.enabled,
      started: this.started,
      passed: this.passed,
      failure: this.failure,
      elapsed: this.elapsed,
      wallElapsed: this.wallElapsed,
      frames: this.frames,
      state: this.game.state,
      wave: this.ctx.enemies.wave,
      aliveEnemies: this.ctx.enemies.aliveCount(),
      queuedEnemies: this.ctx.enemies.queue.length,
      score: Math.floor(this.game.score),
      kills: this.game.kills,
      hp: Math.floor(this.ctx.player.hp),
      metrics: this.ctx.metrics.snapshot(),
    };
  }
}
