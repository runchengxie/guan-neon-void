import { STEER_RATE, steerDelta } from './control-mode.js';
import { iconSvg } from './icons.js';
import {
  type ButtonCode,
  type CdKey,
  HOLD_BUTTONS,
  TAP_BUTTONS,
  type TouchButtonDef,
} from './touch-control-buttons.js';
import { TouchMissileChip } from './touch-missile-chip.js';
import { TouchWingmanSelector } from './touch-wingman-selector.js';
import type { PlayerWeapon } from './types/entities.js';
import type { RuntimeContext } from './types/runtime.js';
import type { WingmanMode } from './types/settings.js';

/* Touch overlay: a virtual joystick steers the ship (fed into the same
 * Input mouse-delta path as pointer-lock aiming) and a button cluster maps
 * to the existing key/button codes, so Player logic stays input-agnostic.
 * Firing is automatic while a target sits inside the crosshair cone. */

interface CdEntry {
  btn: HTMLButtonElement;
  fill: HTMLDivElement;
  cur: CdKey;
  max: CdKey;
}

interface TouchSettings {
  sensitivity: number;
  alwaysFire: boolean;
  wingmanMode?: WingmanMode;
}

export class TouchControls {
  // settings: live object owned by main.js ({ sensitivity, alwaysFire, ... })
  ctx: RuntimeContext;
  doc: Document;
  onPause: () => void;
  settings: TouchSettings;
  enabled: boolean;
  stickId: number | null;
  axisX: number;
  axisY: number;
  autoFiring: boolean;
  root: HTMLElement | null;
  stick!: HTMLDivElement;
  knob!: HTMLDivElement;
  btns: Record<string, HTMLButtonElement>;
  cds: CdEntry[];
  pauseBtn!: HTMLButtonElement;
  missileChip: TouchMissileChip;
  wingmanSelector: TouchWingmanSelector;

  constructor(ctx: RuntimeContext, {
    documentRef = document,
    onPause = () => {},
    onWingmanMode = () => {},
    settings = null,
  }: {
    documentRef?: Document;
    onPause?: () => void;
    onWingmanMode?: (mode: WingmanMode) => void;
    settings?: TouchSettings | null;
  } = {}) {
    this.ctx = ctx;
    this.doc = documentRef;
    this.onPause = onPause;
    this.settings = settings || { sensitivity: 1, alwaysFire: false };
    this.missileChip = new TouchMissileChip(ctx);
    this.wingmanSelector = new TouchWingmanSelector(ctx, documentRef, this.settings, onWingmanMode);
    this.enabled = false;
    this.stickId = null;
    this.axisX = 0;
    this.axisY = 0;
    this.autoFiring = false;
    this.root = null;
    this.btns = {};
    this.cds = [];
  }

  build() {
    if (this.root) return;
    const doc = this.doc;
    const root = doc.createElement('div');
    root.id = 'touch-ui';
    root.className = 'hidden';

    this.stick = doc.createElement('div');
    this.stick.id = 'touch-stick';
    this.knob = doc.createElement('div');
    this.knob.id = 'touch-knob';
    this.stick.appendChild(this.knob);
    root.appendChild(this.stick);

    const cluster = doc.createElement('div');
    cluster.id = 'touch-buttons';
    const ICON: Record<string, string> = { boost: 'engine', dash: 'dash', flare: 'flare', nova: 'nova' };
    for (const def of TAP_BUTTONS) {
      cluster.appendChild(this.buildActionButton(def, ICON));
    }
    this.wingmanSelector.build(root, cluster);
    for (const def of HOLD_BUTTONS) {
      cluster.appendChild(this.buildActionButton(def, ICON));
    }
    root.appendChild(cluster);

    this.pauseBtn = doc.createElement('button');
    this.pauseBtn.type = 'button';
    this.pauseBtn.id = 'touch-pause';
    this.pauseBtn.textContent = 'Ⅱ';
    this.pauseBtn.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      this.onPause();
    });
    root.appendChild(this.pauseBtn);

    this.bindStick();
    doc.body.appendChild(root);
    this.root = root;
  }

  private buildActionButton(def: TouchButtonDef, icons: Record<string, string>): HTMLButtonElement {
    const doc = this.doc;
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = `touch-btn touch-${def.act}`;
    const iconName = icons[def.act];
    if (iconName) {
      const ic = doc.createElement('span');
      ic.className = 'touch-ic';
      ic.innerHTML = iconSvg(iconName, { size: 22 });
      btn.appendChild(ic); // appendChild only — keeps the vitest DOM mock green
    }
    if (def.cd) {
      const fill = doc.createElement('div');
      fill.className = 'touch-cd';
      btn.appendChild(fill);
      this.cds.push({ btn, fill, cur: def.cd[0], max: def.cd[1] });
    }
    const label = doc.createElement('span');
    label.textContent = def.label;
    btn.appendChild(label);
    this.bindButton(btn, def.code);
    this.btns[def.act] = btn;
    return btn;
  }

  bindButton(btn: HTMLButtonElement, code: ButtonCode) {
    const input = this.ctx.input;
    const heldIds = new Set<number>();
    const press = (event: PointerEvent) => {
      event.preventDefault();
      heldIds.add(event.pointerId);
      btn.setPointerCapture?.(event.pointerId);
      btn.classList.add('held');
      if (code.key !== undefined) {
        if (!input.keys.has(code.key)) input.justKeys.add(code.key);
        input.keys.add(code.key);
      } else {
        if (!input.buttons.has(code.btn as number)) input.justButtons.add(code.btn as number);
        input.buttons.add(code.btn as number);
      }
    };
    const release = (event: PointerEvent) => {
      const id = event?.pointerId;
      // ignore releases for pointers that never started on this button
      if (id !== undefined && !heldIds.has(id)) return;
      if (id !== undefined) {
        heldIds.delete(id);
        try { btn.releasePointerCapture?.(id); } catch { /* already released */ }
      } else {
        heldIds.clear();
      }
      // another finger may still be holding this button
      if (heldIds.size > 0) return;
      btn.classList.remove('held');
      if (code.key !== undefined) input.keys.delete(code.key);
      else input.buttons.delete(code.btn as number);
    };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
  }

  bindWeaponChip(chip: HTMLElement, weapon: PlayerWeapon): void {
    if (weapon !== 'missile') {
      chip.addEventListener('pointerup', (event) => {
        event.preventDefault();
        this.ctx.player.setWeapon(weapon);
      });
      return;
    }
    this.missileChip.bind(chip);
  }

  bindStick() {
    const stick = this.stick;
    const setAxes = (event: PointerEvent) => {
      const rect = stick.getBoundingClientRect();
      const radius = rect.width / 2;
      const dx = event.clientX - (rect.left + radius);
      const dy = event.clientY - (rect.top + radius);
      const len = Math.hypot(dx, dy);
      const clampK = len > radius ? radius / len : 1;
      this.axisX = (dx * clampK) / radius;
      this.axisY = (dy * clampK) / radius;
      this.knob.style.transform =
        `translate(${this.axisX * radius * 0.55}px, ${this.axisY * radius * 0.55}px)`;
    };
    stick.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      this.stickId = event.pointerId;
      stick.setPointerCapture?.(event.pointerId);
      setAxes(event);
    });
    stick.addEventListener('pointermove', (event) => {
      if (event.pointerId === this.stickId) setAxes(event);
    });
    const releaseStick = (event: PointerEvent) => {
      if (event.pointerId !== this.stickId) return;
      this.stickId = null;
      this.axisX = 0;
      this.axisY = 0;
      this.knob.style.transform = 'translate(0px, 0px)';
      try { stick.releasePointerCapture?.(event.pointerId); } catch { /* already released */ }
    };
    stick.addEventListener('pointerup', releaseStick);
    stick.addEventListener('pointercancel', releaseStick);
  }

  enable() {
    this.build();
    this.enabled = true;
    this.root!.classList.remove('hidden');
  }

  disable() {
    this.enabled = false;
    this.stickId = null;
    this.axisX = 0;
    this.axisY = 0;
    this.stopAutoFire();
    this.missileChip.reset();
    this.wingmanSelector.reset();
    this.root?.classList.add('hidden');
  }

  get gameplayTimeScale(): number {
    return this.wingmanSelector.gameplayTimeScale;
  }

  stopAutoFire() {
    if (!this.autoFiring) return;
    this.autoFiring = false;
    this.ctx.input.buttons.delete(0);
  }

  /* feed steering + auto-fire into Input; call once per frame before Player.update */
  update(dt: number) {
    if (!this.enabled) return;
    const { input, game, player } = this.ctx;
    const playing = game.state === 'playing';
    this.wingmanSelector.update(dt);
    this.missileChip.update(dt, playing);

    if (playing && (this.axisX !== 0 || this.axisY !== 0)) {
      const rate = STEER_RATE * this.settings.sensitivity;
      input.dx += steerDelta(this.axisX, dt, rate);
      input.dy += steerDelta(this.axisY, dt, rate);
    }

    // auto-fire pulse/laser while a target sits in the crosshair cone
    // (or permanently with the always-fire setting);
    // missiles stay manual so ammo is never wasted
    const wantFire = playing && !player.dead && player.weapon !== 'missile'
      && (this.settings.alwaysFire || !!player.target);
    if (wantFire && !this.autoFiring) {
      this.autoFiring = true;
      input.justButtons.add(0);
      input.buttons.add(0);
    } else if (!wantFire && this.autoFiring) {
      this.stopAutoFire();
    }

    // cooldown fills + status badges (replaces the desktop skill bar)
    for (const cd of this.cds) {
      const frac = Math.min(Math.max(player[cd.cur] / player[cd.max], 0), 1);
      cd.fill.style.height = `${frac * 100}%`;
      cd.btn.classList.toggle('oncd', frac > 0);
    }
    this.btns.boost.classList.toggle('oncd', player.energy <= 3);
  }

  destroy() {
    this.disable();
    this.root?.remove();
    this.root = null;
  }
}
