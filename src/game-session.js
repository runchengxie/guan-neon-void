
import { scoreForKill } from './scoring';

export class GameSession {
  constructor(ctx, {
    storage = globalThis.localStorage,
    autoTest = false,
    onMenuHighScore = () => {},
    onGameOver = (_score) => {},
    shouldLockPointer = () => Boolean(true),
    onBossSpawn = () => {},
    onWingmanEvent = () => {},
  } = {}) {
    this.ctx = ctx;
    this.storage = storage;
    this.autoTest = autoTest;
    this.onMenuHighScore = onMenuHighScore;
    this.onGameOver = onGameOver;
    this.onBossSpawn = onBossSpawn;
    this.onWingmanEvent = onWingmanEvent;
    this.shouldLockPointer = shouldLockPointer;
    this.state = 'menu';
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.comboT = 0;
    this.hi = Number(storage?.getItem('neonvoid.hi') || 0);
    this.dieT = 0;
    this.pendingResume = false;
    this.pendingUpgrade = false;
  }

  addScore(amount) {
    this.score += amount;
  }

  registerKill(baseScore, pos = null) {
    this.combo++;
    this.comboT = 4;
    const gained = scoreForKill(baseScore, this.combo);
    this.score += gained;
    this.kills++;
    if (this.combo >= 2) this.ctx.hud.comboPop();
    if (pos) this.ctx.hud.killPopup(pos, `+${gained}`);
    this.ctx.player.onKill();
  }

  updateCombo(dt) {
    if (this.comboT <= 0) return;
    this.comboT -= dt;
    if (this.comboT <= 0) this.combo = 0;
  }

  start() {
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.comboT = 0;
    this.pendingUpgrade = false;
    const { fx, proj, enemies, player, env, hud, audio, input } = this.ctx;
    fx.reset();
    proj.reset();
    enemies.reset();
    player.reset();
    env.reset();
    hud.setWave('-');
    hud.hideBoss();
    this.state = 'playing';
    hud.showScreen('none');
    enemies.startWaves();
    audio.resume();
    audio.startMusic();
    audio.setIntensity(1);
    hud.banner('作战开始', '交战', 1.8);
    if (!this.autoTest && this.shouldLockPointer()) input.lock();
  }

  gameOver() {
    if (this.state !== 'playing') return;
    this.state = 'dying';
    this.dieT = 1.7;
    this.ctx.audio.setIntensity(1);
  }

  finishGameOver() {
    this.state = 'gameover';
    const score = Math.floor(this.score);
    const isNewHi = score > this.hi;
    if (isNewHi) {
      this.hi = score;
      this.storage?.setItem('neonvoid.hi', String(score));
    }
    this.ctx.input.unlock();
    this.ctx.hud.showGameOver(score, this.ctx.enemies.wave, this.kills, isNewHi);
    this.ctx.audio.stopMusic();
    this.onGameOver(score);
  }

  toMenu() {
    this.state = 'menu';
    const { input, audio, hud, fx, proj, enemies, player } = this.ctx;
    input.unlock();
    audio.stopMusic();
    audio.laserStop();
    hud.showScreen('menu');
    hud.setWarning(false);
    fx.reset();
    proj.reset();
    enemies.reset();
    player.reset();
    this.onMenuHighScore();
  }
}
