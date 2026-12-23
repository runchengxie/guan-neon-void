import * as THREE from 'three';
import { clamp } from '../core/utils.js';
import { t } from '../i18n.js';
import { SHIP_COLORS } from '../models/ships.js';
import type { Player } from '../player/player';
import type {
  CommOptions,
  EnemyEntity,
  GameStats,
  HudElementMap,
  Powerup,
} from '../types/entities';
import type { RuntimeContext } from '../types/runtime';
import { iconSvg } from './icons.js';
import { portraitPath } from './portrait-path.js';
import { viewHeight, viewWidth } from './viewport.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

/** @returns {HTMLElement} */
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

export class HUD {
  ctx: RuntimeContext;
  el: HudElementMap;
  private readonly supportStatus = $('support-status');
  private readonly escortMark = $('escort-mark');
  private readonly supportMark = $('support-mark');
  radar: HTMLCanvasElement;
  rctx: CanvasRenderingContext2D;
  last: Record<string, string | boolean>;
  bannerT: number;
  hitT: number;
  comboVisible: boolean;
  current: string;

  // offscreen indicator pool
  inds: HTMLDivElement[];
  // damage direction marker pool
  dmgMarks: { el: HTMLDivElement; t: number }[];
  // kill popup pool
  pops: { el: HTMLDivElement; t: number }[];

  // missile-warning accumulator (re-created lazily; `?? 0` guards first frame)
  mwarnAcc: number;
  // comm fade timers
  _commT?: number;
  _commT2?: number;

  constructor(ctx: RuntimeContext) {
    this.ctx = ctx;
    this.el = {
      hud: $('hud'),
      score: $('ui-score'), hi: $('ui-hi'), wave: $('ui-wave'), kills: $('ui-kills'),
      combo: $('combo'), comboN: $('ui-combo'),
      bossUi: $('boss-ui'), bossName: $('boss-name'), bossFill: $('boss-fill'),
      banner: $('banner'), bannerMain: $('banner-main'), bannerSub: $('banner-sub'),
      warning: $('warning'), missileWarn: $('missile-warn'),
      hpFill: $('hp-fill'), shieldFill: $('shield-fill'), shieldBoostBadge: $('shield-boost-badge'), energyFill: $('energy-fill'),
      companion: $('companion'), companionFill: $('companion-fill'),
      missiles: $('ui-missiles'), power: $('ui-power'),
      wpnPulse: $('wpn-pulse'), wpnMissile: $('wpn-missile'), wpnLaser: $('wpn-laser'),
      dashCd: $('dash-cd'), novaCd: $('nova-cd'), flareCd: $('flare-cd'),
      strikeFill: $('strike-fill'), strikeCd: $('strike-cd'),
      skillDash: $('skill-dash'), skillNova: $('skill-nova'), skillFlare: $('skill-flare'),
      skillStrike: $('skill-strike'),
      hitmarker: $('hitmarker'), lockBox: $('lock-box'),
      leadDot: $('lead-dot'), crosshair: $('crosshair'),
      vignette: $('vignette'), lowhp: $('lowhp'),
      toasts: $('toasts'), indicators: $('indicators'),
      dmgMarkers: $('dmg-markers'), popups: $('popups'),
      menu: $('menu'), pause: $('pause'), gameover: $('gameover'), victory: $('victory'), upgrade: $('upgrade'),
      settings: $('settings'), leaderboard: $('leaderboard'), wishpool: $('wishpool'),
      story: $('story'), chapter: $('chapter-select'),
      hub: $('hub'), hangar: $('hangar'),
      comm: $('comm'),
      commAvatar: $('comm-avatar'),
      commName: $('comm-name'),
      commText: $('comm-text'),
      upgradeCards: $('upgrade-cards'),
      goScore: $('go-score'), goWave: $('go-wave'), goKills: $('go-kills'), goHi: $('go-hi'),
      voScore: $('vo-score'), voWave: $('vo-wave'), voKills: $('vo-kills'), voHi: $('vo-hi'),
      menuHi: $('menu-hi'),
    };
    this.decorateIcons();
    this.radar = $('radar') as HTMLCanvasElement;
    this.rctx = this.radar.getContext('2d') as CanvasRenderingContext2D;
    this.last = {};
    this.bannerT = 0;
    this.hitT = 0;
    this.comboVisible = false;
    this.current = 'menu';
    this.inds = [];
    this.dmgMarks = [];
    this.pops = [];
    this.mwarnAcc = 0;

    // offscreen indicator pool
    for (let i = 0; i < 9; i++) {
      const d = document.createElement('div');
      d.className = 'ind';
      d.style.display = 'none';
      this.el.indicators.appendChild(d);
      this.inds.push(d);
    }

    // damage direction marker pool
    for (let i = 0; i < 6; i++) {
      const d = document.createElement('div');
      d.className = 'dmg-marker';
      this.el.dmgMarkers.appendChild(d);
      this.dmgMarks.push({ el: d, t: 0 });
    }

    // kill popup pool
    for (let i = 0; i < 8; i++) {
      const d = document.createElement('div');
      d.className = 'pop';
      d.style.display = 'none';
      this.el.popups.appendChild(d);
      this.pops.push({ el: d, t: 0 });
    }
  }

  /* Inject the unified stroke icons into the static HUD (weapon bar + skills).
   * Icons are inserted as the first child so existing <i> hotkey badges and the
   * .cd cooldown overlays keep their place; they inherit currentColor so the
   * .active / .oncd color states still tint them. */
  decorateIcons(): void {
    this.injectIcon(this.el.wpnPulse, 'pulse', 16);
    this.injectIcon(this.el.wpnMissile, 'missile', 16);
    this.injectIcon(this.el.wpnLaser, 'laser', 16);
    this.injectIcon($('wpn-pow'), 'power', 14);
    this.injectIcon(this.el.skillDash, 'dash', 20);
    this.injectIcon(this.el.skillFlare, 'flare', 20);
    this.injectIcon(this.el.skillNova, 'nova', 20);
  }

  injectIcon(el: HTMLElement, name: string, size = 18): void {
    if (!el) return;
    const span = document.createElement('span');
    span.className = 'hud-ic';
    span.innerHTML = iconSvg(name, { size });
    el.insertBefore(span, el.firstChild);
  }

  setText(key: string, el: HTMLElement, val: string): void {
    if (this.last[key] !== val) {
      this.last[key] = val;
      el.textContent = val;
    }
  }

  /* ---------------- events ---------------- */
  banner(main: string, sub = '', dur = 2.2, compact = false): void {
    this.el.bannerMain.textContent = main;
    this.el.bannerSub.textContent = sub;
    this.el.banner.classList.remove('hidden', 'out', 'show');
    this.el.banner.classList.toggle('compact', compact);
    void this.el.banner.offsetWidth;
    this.el.banner.classList.add('show');
    this.bannerT = dur;
  }

  toast(text: string, colorHex = 0x00f6ff, avatar: string | null = null): void {
    const d = document.createElement('div');
    d.className = 'toast';
    if (avatar) {
      const a = document.createElement('span');
      a.className = 'toast-avatar';
      a.style.backgroundImage = `url("${portraitPath(avatar)}")`;
      d.appendChild(a);
    }
    const span = document.createElement('span');
    span.textContent = text;
    d.appendChild(span);
    d.style.color = `#${colorHex.toString(16).padStart(6, '0')}`;
    d.style.textShadow = `0 0 10px #${colorHex.toString(16).padStart(6, '0')}`;
    this.el.toasts.appendChild(d);
    while (this.el.toasts.children.length > 4) this.el.toasts.removeChild(this.el.toasts.firstChild as Node);
    setTimeout(() => { if (d.parentNode) d.parentNode.removeChild(d); }, 1750);
  }

  hit(): void {
    this.el.hitmarker.classList.remove('show');
    void this.el.hitmarker.offsetWidth;
    this.el.hitmarker.classList.add('show');
  }

  /* non-blocking in-game dialogue line (radio chatter). Never pauses play;
   * auto-fades after a few seconds. portrait + colorHex drive the avatar. */
  /**
   * @param {string} name
   * @param {string} text
   * @param {CommOptions} [opts]
   */
  comm(name: string, text: string, opts: CommOptions = {}): void {
    const { colorHex, portrait, mood } = opts;
    const el = this.el.comm;
    const avatar = this.el.commAvatar;
    this.el.commName.textContent = name || '';
    this.el.commText.textContent = text || '';
    // 立绘解析：字符串直接用；对象按 mood 取图，缺省回退 neutral / 首图。
    const portraitUrl = portrait && typeof portrait === 'object'
      ? ((mood && portrait[mood]) || portrait.neutral || Object.values(portrait)[0] || null)
      : (portrait || null);
    if (portraitUrl) {
      avatar.style.backgroundImage = `url("${portraitPath(portraitUrl)}")`;
      avatar.textContent = '';
      avatar.classList.add('has-img');
    } else {
      avatar.style.backgroundImage = '';
      avatar.textContent = (name || '？').slice(0, 1);
      avatar.classList.remove('has-img');
    }
    // AI portraits use a closer facial crop than navigator/animal portraits.
    // This keeps expressions legible in combat without globally zooming boss art.
    avatar.classList.toggle('ai-avatar', !!portraitUrl?.includes('companion-'));
    if (colorHex !== undefined) {
      const hex = `#${colorHex.toString(16).padStart(6, '0')}`;
      // 头像方块用柔和阴影（去霓虹光晕，保留萌妹头像本色）；名字/文字仍带主题色辉光。
      avatar.style.boxShadow = '0 1px 3px rgba(0, 0, 0, 0.18)';
      this.el.commName.style.color = hex;
      this.el.commName.style.textShadow = `0 0 10px ${hex}`;
    }
    clearTimeout(this._commT);
    clearTimeout(this._commT2);
    el.classList.remove('show');
    el.classList.remove('hidden');
    void el.offsetWidth; // restart the fade-in transition
    el.classList.add('show');
    this._commT = setTimeout(() => {
      el.classList.remove('show');
      this._commT2 = setTimeout(() => el.classList.add('hidden'), 400);
    }, 4200);
  }

  /* red arrow at screen edge pointing toward the damage source */
  damageFrom(worldPos: THREE.Vector3): void {
    let slot = this.dmgMarks[0];
    for (const m of this.dmgMarks) if (m.t <= 0) { slot = m; break; }
    _v2.copy(worldPos).applyMatrix4(this.ctx.camera.matrixWorldInverse);
    const ang = Math.atan2(_v2.y, _v2.x);
    const cx = viewWidth() / 2, cy = viewHeight() / 2;
    const R = Math.min(cx, cy) * 0.42;
    const px = cx + Math.cos(ang) * R;
    const py = cy - Math.sin(ang) * R;
    const deg = -(ang * 180 / Math.PI) - 90; // arrow points outward
    slot.el.style.transform = `translate(${px - 22}px, ${py - 8}px) rotate(${deg}deg)`;
    slot.t = 0.9;
  }

  killPopup(worldPos: THREE.Vector3, text: string): void {
    _v.copy(worldPos).project(this.ctx.camera);
    if (_v.z >= 1) return;
    let slot = this.pops[0];
    for (const p of this.pops) if (p.t <= 0) { slot = p; break; }
    const el = slot.el;
    el.textContent = text;
    el.style.left = `${(_v.x * 0.5 + 0.5) * viewWidth()}px`;
    el.style.top = `${(-_v.y * 0.5 + 0.5) * viewHeight()}px`;
    el.style.display = 'block';
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    slot.t = 1;
  }

  damageFlash(cls: string): void {
    this.el.vignette.classList.remove('dmg', 'shield-hit');
    void this.el.vignette.offsetWidth;
    this.el.vignette.classList.add(cls);
  }

  skillFlash(which: string): void {
    const el = which === 'dash' ? this.el.skillDash
      : which === 'flare' ? this.el.skillFlare
        : which === 'strike' ? this.el.skillStrike : this.el.skillNova;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }

  setWave(w: string | number): void { this.setText('wave', this.el.wave, String(w)); }

  setWarning(on: boolean): void {
    this.el.warning.classList.toggle('hidden', !on);
  }

  showBoss(name: string): void {
    this.el.bossName.textContent = name;
    this.el.bossUi.classList.remove('hidden');
    this.bossHp(1);
  }

  hideBoss(): void { this.el.bossUi.classList.add('hidden'); }

  bossHp(frac: number): void {
    this.el.bossFill.style.transform = `scaleX(${clamp(frac, 0, 1)})`;
  }

  comboPop(): void {
    this.el.combo.classList.remove('pop');
    void this.el.combo.offsetWidth;
    this.el.combo.classList.add('pop');
  }

  /* ---------------- screens ---------------- */
  showScreen(name: string): void {
    // A hidden button can still receive Enter until the next layout pass.
    const focused = document.activeElement;
    if (name !== this.current && focused instanceof HTMLElement && this.el[this.current]?.contains(focused)) {
      focused.blur();
    }
    for (const s of ['menu', 'pause', 'gameover', 'victory', 'upgrade', 'settings', 'leaderboard', 'wishpool', 'story', 'chapter', 'hub', 'hangar']) {
      this.el[s].classList.toggle('hidden', s !== name);
    }
    this.current = name;
    // settings/leaderboard/wishpool/chapter/hangar opened from the main menu keep the HUD hidden
    const overMenu = (name === 'settings' || name === 'leaderboard' || name === 'wishpool' || name === 'chapter' || name === 'hangar') && this.ctx.game?.state === 'menu';
    this.el.hud.classList.toggle('hidden', name === 'menu' || overMenu);
  }

  showGameOver(score: number, wave: number, kills: number, isNewHi: boolean): void {
    this.el.goScore.textContent = String(score);
    this.el.goWave.textContent = String(wave);
    this.el.goKills.textContent = String(kills);
    this.el.goHi.classList.toggle('hidden', !isNewHi);
    this.showScreen('gameover');
  }

  showVictory(score: number, wave: number, kills: number, isNewHi: boolean): void {
    this.el.voScore.textContent = String(score);
    this.el.voWave.textContent = String(wave);
    this.el.voKills.textContent = String(kills);
    this.el.voHi.classList.toggle('hidden', !isNewHi);
    this.showScreen('victory');
  }

  /* ---------------- per-frame ---------------- */
  update(dt: number): void {
    const { player, game } = this.ctx;
    this.tickTransients(dt);
    this.updateStats(game, player);
    this.updateBars(player);
    this.updateWeaponsAndSkills(player);
    this.updateSupport(player);
    this.updateMissileWarning(dt, player);
    this.updateLockIndicators(player);
    this.updateIndicators();
    this.drawRadar();
  }

  // damage markers, kill popups and the banner fade
  tickTransients(dt: number): void {
    for (const m of this.dmgMarks) {
      if (m.t > 0) {
        m.t -= dt;
        m.el.style.opacity = String(Math.max(0, m.t / 0.9));
      }
    }
    for (const p of this.pops) {
      if (p.t > 0) {
        p.t -= dt;
        if (p.t <= 0) p.el.style.display = 'none';
      }
    }
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) {
        this.el.banner.classList.remove('show');
        this.el.banner.classList.add('out');
      }
    }
  }

  updateStats(game: GameStats & { practice: boolean }, player: Player): void {
    this.setText('score', this.el.score, String(Math.floor(game.score)));
    this.setText('hi', this.el.hi, String(game.practice ? game.hi : Math.max(game.hi, Math.floor(game.score))));
    this.setText('kills', this.el.kills, String(game.kills));
    // 导弹无限但受冷却限制：过载时显示 ⚡，冷却中显示剩余秒数，就绪显示 ×N（每轮齐射数）
    const missileReady = player.missileT <= 0;
    this.setText('missiles', this.el.missiles,
      player.overloaded ? '⚡' : missileReady ? `×${Math.max(1, player.missileVolley)}` : player.missileT.toFixed(1));
    this.setText('power', this.el.power, String(player.power));

    const showCombo = game.combo >= 2 && game.comboT > 0;
    if (showCombo !== this.comboVisible) {
      this.comboVisible = showCombo;
      this.el.combo.classList.toggle('hidden', !showCombo);
    }
    if (showCombo) this.setText('combo', this.el.comboN, String(game.combo));
  }

  updateBars(player: Player): void {
    this.el.hpFill.style.transform = `scaleX(${clamp(player.hp / player.maxHp, 0, 1)})`;
    this.el.hpFill.classList.toggle('low', player.hp < 30);
    this.el.shieldFill.style.transform = `scaleX(${clamp(player.shield / player.maxShield, 0, 1)})`;
    this.el.shieldFill.classList.toggle('boosted', player.shieldBoosted);
    this.el.shieldBoostBadge.classList.toggle('hidden', !player.shieldBoosted);
    this.el.energyFill.style.transform = `scaleX(${clamp(player.energy / player.maxEnergy, 0, 1)})`;
    this.el.strikeFill.style.transform = `scaleX(${clamp(player.strikeCharge / player.maxStrikeCharge, 0, 1)})`;
    this.el.lowhp.classList.toggle('hidden', !(player.hp < 30 && !player.dead));
  }

  updateWeaponsAndSkills(player: Player): void {
    const w = player.weapon;
    if (this.last.weapon !== w) {
      this.last.weapon = w;
      this.el.wpnPulse.classList.toggle('active', w === 'pulse');
      this.el.wpnMissile.classList.toggle('active', w === 'missile');
      this.el.wpnLaser.classList.toggle('active', w === 'laser');
    }

    const dashF = clamp(player.dashCd / player.dashCdMax, 0, 1);
    const novaF = clamp(player.novaCd / player.novaCdMax, 0, 1);
    const flareF = clamp(player.flareCd / player.flareCdMax, 0, 1);
    const strikeF = clamp(player.strikeCharge / player.maxStrikeCharge, 0, 1);
    this.el.dashCd.style.height = `${dashF * 100}%`;
    this.el.novaCd.style.height = `${novaF * 100}%`;
    this.el.flareCd.style.height = `${flareF * 100}%`;
    this.el.strikeCd.style.height = `${(1 - strikeF) * 100}%`;
    this.el.skillDash.classList.toggle('oncd', dashF > 0);
    this.el.skillNova.classList.toggle('oncd', novaF > 0);
    this.el.skillFlare.classList.toggle('oncd', flareF > 0);
    this.el.skillStrike.classList.toggle('oncd', strikeF < 1);
  }

  private updateEscort(player: Player) {
    const s = player.support;
    const e = s.escorting && s.threat;
    this.escortMark.classList.toggle('hidden', !e);
    if (!e) return;
    _v.copy(e.pos).applyMatrix4(this.ctx.camera.matrixWorldInverse);
    const rear = _v.z >= 0;
    const x = _v.x;
    _v.applyMatrix4(this.ctx.camera.projectionMatrix);
    this.escortMark.style.left = (rear ? (x < 0 ? 10 : 90) : clamp((_v.x + 1) * 50, 10, 90)) + '%';
    this.escortMark.style.top = (rear ? 50 : clamp((1 - _v.y) * 50, 14, 78)) + '%';
    const icon = rear ? (x < 0 ? '◀' : '▶') : '▲';
    this.setText('escort', this.escortMark, icon + ' ' + s.integrity + '/3 · ' + Math.ceil(s.countdown) + 's');
  }

  private updateSupport(player: Player) {
    this.updateEscort(player);
    const support = player.support;
    const active = support.active;
    const ready = active && player.strikeCharge >= player.maxStrikeCharge;
    const target = ready && support.target;
    this.supportStatus.classList.toggle('hidden', !active);
    this.supportMark.classList.toggle('hidden', !target);
    if (!active) return;
    const cd = Math.ceil(support.cooldown);
    const status = !support.integrity && this.ctx.enemies.wave === 11 ? t('support.guard') + ' ×' : ready && !target ? t('support.wait') : t('support.guard') + (cd ? ' ' + cd + 's' : ' ✓');
    this.setText('supportStatus', this.supportStatus, status);
    if (!target) return;
    _v.copy(target.pos).project(this.ctx.camera);
    this.setText('supportMode', this.supportMark, t('support.' + support.mode));
    this.supportMark.style.left = clamp((_v.x + 1) * 50, 9, 91) + '%';
    this.supportMark.style.top = clamp((1 - _v.y) * 50, 12, 88) + '%';
  }

  // incoming-missile warning: banner + beeper + edge arrow toward the threat
  updateMissileWarning(dt: number, player: Player): void {
    const inc = this.ctx.proj.nearestHostileMissile(player.pos, 600);
    const incDist = inc ? Math.sqrt(inc.pos.distanceToSquared(player.pos)) : null;
    this.el.missileWarn.classList.toggle('hidden', !inc || player.dead);
    this.ctx.audio.missileWarnTick(dt, player.dead ? null : incDist);
    if (inc && !player.dead) {
      this.mwarnAcc = (this.mwarnAcc ?? 0) - dt;
      if (this.mwarnAcc <= 0) {
        this.mwarnAcc = 0.3;
        this.damageFrom(inc.pos);
      }
    }
  }

  // lock box + intercept lead dot
  updateLockIndicators(player: Player): void {
    const camera = this.ctx.camera;
    let lockShown = false;
    let leadShown = false;
    if (player.target && !player.dead) {
      _v.copy(player.target.pos).project(camera);
      if (_v.z < 1) {
        const x = (_v.x * 0.5 + 0.5) * viewWidth();
        const y = (-_v.y * 0.5 + 0.5) * viewHeight();
        const d = player.target.pos.distanceTo(player.pos);
        const s = clamp(3600 / d, 30, 70);
        this.el.lockBox.style.width = `${s}px`;
        this.el.lockBox.style.height = `${s}px`;
        this.el.lockBox.style.left = `${x - s / 2}px`;
        this.el.lockBox.style.top = `${y - s / 2}px`;
        this.el.lockBox.style.margin = '0';
        lockShown = true;
      }
      // where to aim to intercept the target
      _v.copy(player.interceptPoint).project(camera);
      if (_v.z < 1) {
        this.el.leadDot.style.left = `${(_v.x * 0.5 + 0.5) * viewWidth()}px`;
        this.el.leadDot.style.top = `${(-_v.y * 0.5 + 0.5) * viewHeight()}px`;
        this.el.leadDot.classList.toggle('assist', player.assist);
        leadShown = true;
      }
    }
    this.el.lockBox.classList.toggle('hidden', !lockShown);
    this.el.leadDot.classList.toggle('hidden', !leadShown);
    if (this.last.assist !== player.assist) {
      this.last.assist = player.assist;
      this.el.crosshair.classList.toggle('assist', player.assist);
    }
  }

  updateIndicators(): void {
    const { player, camera, enemies } = this.ctx;
    const cx = viewWidth() / 2, cy = viewHeight() / 2;
    const rx = cx - 80, ry = cy - 80;
    let used = 0;

    if (!player.dead) {
      // sort by priority: boss first, then nearest
      const sorted: EnemyEntity[] = [];
      for (const e of enemies.list as EnemyEntity[]) {
        if (!e.active) continue;
        sorted.push(e);
      }
      sorted.sort((a, b) => (b.isBoss ? 1 : 0) - (a.isBoss ? 1 : 0) ||
        a.pos.distanceToSquared(player.pos) - b.pos.distanceToSquared(player.pos));

      for (const e of sorted) {
        if (used >= this.inds.length) break;
        _v.copy(e.pos).project(camera);
        const onScreen = _v.z < 1 && Math.abs(_v.x) < 0.92 && Math.abs(_v.y) < 0.88;
        if (onScreen) continue;
        // direction in camera space
        _v2.copy(e.pos).applyMatrix4(camera.matrixWorldInverse);
        const ang = Math.atan2(_v2.y, _v2.x);
        const px = cx + Math.cos(ang) * rx;
        const py = cy - Math.sin(ang) * ry;
        const d = this.inds[used++];
        d.style.display = 'block';
        const deg = -(ang * 180 / Math.PI) + 90;
        d.style.transform = `translate(${px - 8}px, ${py - 7}px) rotate(${deg}deg)`;
        const color = e.isBoss ? '#ff2040' : `#${SHIP_COLORS[e.type].toString(16).padStart(6, '0')}`;
        d.style.borderBottomColor = color;
        d.style.filter = `drop-shadow(0 0 6px ${color})`;
      }
    }
    for (let i = used; i < this.inds.length; i++) this.inds[i].style.display = 'none';
  }

  drawRadar(): void {
    const g = this.rctx;
    const { player, enemies } = this.ctx;
    const S = 180, C = S / 2, R = C - 6;
    const RANGE = 640;
    g.clearRect(0, 0, S, S);

    // rings + cross
    g.strokeStyle = 'rgba(0,246,255,0.28)';
    g.lineWidth = 1;
    for (const r of [R, R * 0.62, R * 0.3]) {
      g.beginPath();
      g.arc(C, C, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(C, C - R); g.lineTo(C, C + R);
    g.moveTo(C - R, C); g.lineTo(C + R, C);
    g.stroke();

    // sweep
    const t = performance.now() * 0.0012;
    g.save();
    g.translate(C, C);
    g.rotate(t % (Math.PI * 2));
    const sw = g.createLinearGradient(0, 0, R, 0);
    sw.addColorStop(0, 'rgba(0,246,255,0.25)');
    sw.addColorStop(1, 'rgba(0,246,255,0)');
    g.fillStyle = sw;
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, R, -0.5, 0);
    g.closePath();
    g.fill();
    g.restore();

    // player marker
    g.fillStyle = '#00f6ff';
    g.shadowColor = '#00f6ff';
    g.shadowBlur = 6;
    g.beginPath();
    g.moveTo(C, C - 5);
    g.lineTo(C - 4, C + 4);
    g.lineTo(C + 4, C + 4);
    g.closePath();
    g.fill();

    if (player.dead) { g.shadowBlur = 0; return; }

    // blips in ship-local frame: +x right, -z forward(up)
    const q = player.ship.quaternion;
    const draw = (worldPos: THREE.Vector3, color: string, size: number, isBoss = false) => {
      _v.copy(worldPos).sub(player.pos);
      _v.applyQuaternion(TMPQ.copy(q).invert());
      const dx = _v.x / RANGE * R;
      const dy = _v.z / RANGE * R; // -z forward → up
      const len = Math.hypot(dx, dy);
      let x = dx, y = dy;
      if (len > R) { x = dx / len * R; y = dy / len * R; }
      g.fillStyle = color;
      g.shadowColor = color;
      g.shadowBlur = 5;
      if (isBoss) {
        g.save();
        g.translate(C + x, C + y);
        g.rotate(Math.PI / 4);
        g.fillRect(-3.5, -3.5, 7, 7);
        g.restore();
      } else {
        g.beginPath();
        g.arc(C + x, C + y, size, 0, Math.PI * 2);
        g.fill();
      }
      // altitude tick
      const h = clamp(-_v.y / RANGE * R * 0.8, -10, 10);
      if (Math.abs(h) > 2 && !isBoss) {
        g.strokeStyle = color;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(C + x, C + y);
        g.lineTo(C + x, C + y + h);
        g.stroke();
      }
    };

    for (const e of enemies.list as EnemyEntity[]) {
      if (!e.active) continue;
      const color = e.isBoss ? '#ff2040' : `#${SHIP_COLORS[e.type].toString(16).padStart(6, '0')}`;
      draw(e.pos, color, e.type === 'heavy' ? 3.2 : 2.3, e.isBoss);
    }
    for (const pu of enemies.powerups as Powerup[]) {
      if (!pu.active) continue;
      draw(pu.pos, '#3cff7b', 1.8);
    }
    g.shadowBlur = 0;
  }
}

const TMPQ = new THREE.Quaternion();
