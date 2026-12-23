import { scoreForKill } from '../combat/scoring.js';
import { t } from '../i18n.js';
import type { PlayerWeapon } from '../types/entities.js';
import type { RuntimeContext } from '../types/runtime.js';

type PlayerSkill = 'dash' | 'flare' | 'nova' | 'strike';

export class GameSession {
  ctx: RuntimeContext;
  storage: Storage;
  autoTest: boolean;
  onMenuHighScore: () => void;
  onGameOver: (score: number) => void;
  // 通关（击败终章 Boss）时触发，胜利结算界面在此挂接，与 onGameOver 平行。
  onVictory: (score: number) => void;
  // 运行时 EnemyManager.spawnBoss 以 (kind, name) 调用，与 runtime.ts 中保持一致。
  onBossSpawn: (kind: number, name?: string) => void;
  // 终章 Boss 被击败时触发（kind 为被击败 Boss 的种类），剧情模式 ending 在此挂接。
  onBossDefeated: (kind: number) => void;
  onCompanionEvent: (event: string) => void;
  // 玩家开火（每发一次）时触发，互动序章教学用其检测「是否已射击」。
  onPlayerFire: () => void;
  // 玩家切换武器时触发，参数为切换后的武器；互动序章教学用其检测「是否已切武器」。
  onWeaponSwitch: (w: PlayerWeapon) => void;
  // 玩家释放技能（闪避/热诱/新星/合击）时触发，参数为技能名；互动序章教学用其检测各技能是否已释放。
  onPlayerSkill: (skill: PlayerSkill) => void;
  shouldLockPointer: () => boolean;
  state: string;
  score: number;
  kills: number;
  combo: number;
  comboT: number;
  bestCombo = 0;
  comboTarget = 0;
  practice = false;
  startWave = 1;
  deathCause = 'unknown';
  deathWave = 0;
  onPracticeEnd: (won: boolean) => void = () => {};
  hi: number;
  dieT: number;
  pendingResume: boolean;
  pendingUpgrade: boolean;
  // 每章之间「返回母舰」枢纽屏是否已在本章边界展示过（避免重复弹出）。
  hubShown: boolean;

  constructor(ctx: RuntimeContext, {
    storage = globalThis.localStorage,
    autoTest = false,
    onMenuHighScore = () => {},
    onGameOver = (_score: number) => {},
    onVictory = (_score: number) => {},
    shouldLockPointer = () => Boolean(true),
    onBossSpawn = (_kind: number, _name?: string) => {},
    onBossDefeated = (_kind: number) => {},
    onCompanionEvent = (_event: string) => {},
    onPlayerFire = () => {},
    onWeaponSwitch = (_w: PlayerWeapon) => {},
    onPlayerSkill = (_skill: PlayerSkill) => {},
  }: {
    storage?: Storage;
    autoTest?: boolean;
    onMenuHighScore?: () => void;
    onGameOver?: (score: number) => void;
    onVictory?: (score: number) => void;
    shouldLockPointer?: () => boolean;
    onBossSpawn?: (kind: number, name?: string) => void;
    onBossDefeated?: (kind: number) => void;
    onCompanionEvent?: (event: string) => void;
    onPlayerFire?: () => void;
    onWeaponSwitch?: (w: PlayerWeapon) => void;
    onPlayerSkill?: (skill: PlayerSkill) => void;
  } = {}) {
    this.ctx = ctx;
    this.storage = storage;
    this.autoTest = autoTest;
    this.onMenuHighScore = onMenuHighScore;
    this.onGameOver = onGameOver;
    this.onVictory = onVictory;
    this.onBossSpawn = onBossSpawn;
    this.onBossDefeated = onBossDefeated;
    this.onCompanionEvent = onCompanionEvent;
    this.onPlayerFire = onPlayerFire;
    this.onWeaponSwitch = onWeaponSwitch;
    this.onPlayerSkill = onPlayerSkill;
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
    this.hubShown = false;
  }

  addScore(amount: number) {
    this.score += amount;
  }

  registerKill(baseScore: number, pos: import('three').Vector3 | null = null) {
    this.combo++;
    this.comboT = 4;
    if (this.combo > this.bestCombo) {
      this.bestCombo = this.combo;
      if (this.combo === this.comboTarget) {
        this.ctx.hud.toast(t('flight.goalToast', { count: this.combo }), 0xffc451);
      }
    }
    const gained = scoreForKill(baseScore, this.combo);
    this.score += gained;
    this.kills++;
    if (this.combo >= 2) this.ctx.hud.comboPop();
    if (pos) this.ctx.hud.killPopup(pos, `+${gained}`);
    this.ctx.player.onKill();
  }

  updateCombo(dt: number) {
    if (this.comboT <= 0) return;
    this.comboT -= dt;
    if (this.comboT <= 0) this.combo = 0;
  }

  start(startWave = 1, opts: { waves?: boolean; banner?: boolean; practice?: boolean } = {}) {
    const startWaves = opts.waves ?? true;
    this.startWave = startWave;
    this.practice = opts.practice === true;
    this.deathCause = 'unknown';
    this.deathWave = 0;
    const showBanner = opts.banner ?? true;
    this.bestCombo = 0;
    // Keep the UTC day's goal for the whole run, even across midnight.
    this.comboTarget = !this.practice && !this.autoTest && this.ctx.story?.enabled === false
      ? 3 + Math.floor(Date.now() / 86_400_000) % 4
      : 0;
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.comboT = 0;
    this.pendingUpgrade = false;
    this.hubShown = false;
    const { fx, proj, enemies, player, env, hud, audio, input } = this.ctx;
    fx.reset();
    proj.reset();
    enemies.reset();
    player.reset();
    env.reset(startWaves ? startWave : 1);
    hud.setWave('-');
    hud.hideBoss();
    this.state = 'playing';
    hud.showScreen('none');
    // 互动序章用 waves:false 搭好空场，教学结束后再由外部调 startWaves。
    if (startWaves) enemies.startWaves(startWave);
    audio.resume();
    audio.startMusic();
    audio.setIntensity(1);
    if (showBanner) {
      if (this.practice) hud.banner(t('run.practice'), t('run.unranked'), 2);
      else if (this.comboTarget) hud.banner(t('flight.goalBanner', { count: this.comboTarget }), t('flight.goalHint'), 2);
      else hud.banner(t('flight.launch'), t('flight.engage'), 1.8);
    }
    if (!this.autoTest && this.shouldLockPointer()) input.lock();
  }

  gameOver(cause = 'unknown') {
    if (this.state !== 'playing') return;
    this.deathCause = cause;
    this.deathWave = Math.max(this.startWave, this.ctx.enemies.wave);
    this.state = 'dying';
    this.dieT = 1.7;
    this.ctx.audio.setIntensity(1);
  }

  finishGameOver() {
    this.state = 'gameover';
    const score = Math.floor(this.score);
    const isNewHi = !this.practice && score > this.hi;
    if (isNewHi) {
      this.hi = score;
      this.storage?.setItem('neonvoid.hi', String(score));
    }
    this.ctx.input.unlock();
    this.ctx.hud.showGameOver(score, this.deathWave || this.ctx.enemies.wave, this.kills, isNewHi);
    this.ctx.audio.stopMusic();
    if (this.practice) this.onPracticeEnd(false);
    else this.onGameOver(score);
  }

  // 通关：仅在战斗进行中由终章 Boss 被击败触发，转入胜利结算。
  win() {
    if (this.state !== 'playing') return;
    this.state = 'victory';
    this.ctx.audio.setIntensity(1);
    this.finishVictory();
  }

  finishVictory() {
    this.state = 'victory';
    const score = Math.floor(this.score);
    const isNewHi = !this.practice && score > this.hi;
    if (isNewHi) {
      this.hi = score;
      this.storage?.setItem('neonvoid.hi', String(score));
    }
    this.ctx.input.unlock();
    this.ctx.hud.showVictory(score, this.ctx.enemies.wave, this.kills, isNewHi);
    this.ctx.audio.stopMusic();
    if (this.practice) this.onPracticeEnd(true);
    else this.onVictory(score);
  }

  toMenu() {
    this.state = 'menu';
    this.practice = false;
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
