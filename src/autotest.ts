import * as THREE from 'three';
import { clamp } from './utils.js';
import type { RuntimeContext } from './types/runtime.js';
import type { GameSession } from './game-session.js';

// 自动化冒烟测试控制器：仅在 ?autotest 开关下启用，驱动输入、读取子系统
// 状态并产出快照。纯测试工具，不触碰任何战斗数学。
export class AutotestController {
  ctx: RuntimeContext;
  game: GameSession;
  enabled: boolean;
  startWave: number;
  elapsed: number;
  wallStartedAt: number;
  wallElapsed: number;
  frames: number;
  lastLog: number;
  started: boolean;
  passed: boolean;
  failure: string | null;
  aimVector: THREE.Vector3;

  /**
   * @param ctx 运行时注入的 GameContext
   * @param game 游戏会话（GameSession）
   * @param opts.enabled 是否启用自动测试
   * @param opts.startWave 指定起始波次（1-based，0 表示从第 1 波）
   * @param opts.globalObject 注入测试快照的全局对象（默认 globalThis）
   */
  constructor(
    ctx: RuntimeContext,
    game: GameSession,
    {
      enabled = false,
      startWave = 0,
      // 仅用于测试的全局挂载点；保留 any 以避免侵入 globalThis 类型。
      globalObject = globalThis as any,
    }: { enabled?: boolean; startWave?: number; globalObject?: any } = {},
  ) {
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

  tick(dt: number): void {
    if (!this.enabled) return;
    this.elapsed += dt;
    this.wallElapsed = (performance.now() - this.wallStartedAt) / 1000;
    this.frames++;

    if (this.game.state === 'menu' && this.elapsed > 0.5) this.autoStart();
    if (this.game.state === 'playing') this.autoPilot();
    this.logProgress();
    this.evaluateOutcome();
  }

  autoStart(): void {
    this.game.start();
    if (this.startWave >= 1) {
      this.ctx.enemies.wave = this.startWave - 1;
      this.ctx.enemies.stateT = 0.5;
    }
    this.started = true;
    console.log('[autotest] started');
  }

  autoPilot(): void {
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

  logProgress(): void {
    const logTick = Math.floor(this.elapsed * 10);
    if (logTick % 20 === 0 && logTick !== this.lastLog) {
      this.lastLog = logTick;
      console.log(`[autotest] t=${this.elapsed.toFixed(1)} state=${this.game.state} wave=${this.ctx.enemies.wave} alive=${this.ctx.enemies.aliveCount()} bullets=${this.ctx.proj.n} particles=${this.ctx.fx.n} score=${Math.floor(this.game.score)} kills=${this.game.kills} hp=${Math.floor(this.ctx.player.hp)}`);
    }
  }

  evaluateOutcome(): void {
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
