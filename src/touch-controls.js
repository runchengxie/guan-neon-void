import { STEER_RATE, steerDelta } from './control-mode.js';
import { iconSvg } from './icons.js';

/* Touch overlay: a virtual joystick steers the ship (fed into the same
 * Input mouse-delta path as pointer-lock aiming) and a button cluster maps
 * to the existing key/button codes, so Player logic stays input-agnostic.
 * Firing is automatic while a target sits inside the crosshair cone. */

const HOLD_BUTTONS = [
  { act: 'boost', label: '推进', code: { key: 'ShiftLeft' } },
  { act: 'missile', label: '导弹', code: { btn: 2 } },
];

// cd: [current cooldown, max cooldown] fields on Player, drawn as a fill overlay
const TAP_BUTTONS = [
  { act: 'dash', label: '闪避', code: { key: 'Space' }, cd: ['dashCd', 'dashCdMax'] },
  { act: 'flare', label: '热诱', code: { key: 'KeyC' }, cd: ['flareCd', 'flareCdMax'] },
  { act: 'nova', label: '新星', code: { key: 'KeyR' }, cd: ['novaCd', 'novaCdMax'] },
];

export class TouchControls {
  // settings: live object owned by main.js ({ sensitivity, alwaysFire, ... })
  constructor(ctx, { documentRef = document, onPause = () => {}, settings = null } = {}) {
    this.ctx = ctx;
    this.doc = documentRef;
    this.onPause = onPause;
    this.settings = settings || { sensitivity: 1, alwaysFire: false };
    this.enabled = false;
    this.stickId = null;
    this.axisX = 0;
    this.axisY = 0;
    this.autoFiring = false;
    this.root = null;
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
    this.btns = {};
    this.cds = [];
    const ICON = { boost: 'engine', missile: 'missile', dash: 'dash', flare: 'flare', nova: 'nova' };
    for (const def of [...TAP_BUTTONS, ...HOLD_BUTTONS]) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = `touch-btn touch-${def.act}`;
      const iconName = ICON[def.act];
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
      cluster.appendChild(btn);
    }
    this.missileCount = doc.createElement('i');
    this.missileCount.className = 'touch-count';
    this.btns.missile.appendChild(this.missileCount);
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

  bindButton(btn, code) {
    const input = this.ctx.input;
    const heldIds = new Set();
    const press = (event) => {
      event.preventDefault();
      heldIds.add(event.pointerId);
      btn.setPointerCapture?.(event.pointerId);
      btn.classList.add('held');
      if (code.key !== undefined) {
        if (!input.keys.has(code.key)) input.justKeys.add(code.key);
        input.keys.add(code.key);
      } else {
        if (!input.buttons.has(code.btn)) input.justButtons.add(code.btn);
        input.buttons.add(code.btn);
      }
    };
    const release = (event) => {
      const id = event && event.pointerId;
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
      else input.buttons.delete(code.btn);
    };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
  }

  bindStick() {
    const stick = this.stick;
    const setAxes = (event) => {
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
    const releaseStick = (event) => {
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
    this.root.classList.remove('hidden');
  }

  disable() {
    this.enabled = false;
    this.stickId = null;
    this.axisX = 0;
    this.axisY = 0;
    this.stopAutoFire();
    this.root?.classList.add('hidden');
  }

  stopAutoFire() {
    if (!this.autoFiring) return;
    this.autoFiring = false;
    this.ctx.input.buttons.delete(0);
  }

  /* feed steering + auto-fire into Input; call once per frame before Player.update */
  update(dt) {
    if (!this.enabled) return;
    const { input, game, player } = this.ctx;
    const playing = game.state === 'playing';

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
    const missiles = String(player.missiles);
    if (this.missileCount.textContent !== missiles) this.missileCount.textContent = missiles;
    this.btns.missile.classList.toggle('oncd', player.missiles <= 0);
    this.btns.boost.classList.toggle('oncd', player.energy <= 3);
  }

  destroy() {
    this.disable();
    this.root?.remove();
    this.root = null;
  }
}
