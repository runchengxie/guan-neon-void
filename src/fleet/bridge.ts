import type { WebGLRenderer } from 'three';
import { t } from '../i18n.js';
import type { AudioSys } from '../services/audio.js';
import { getCompanionVoicePack } from '../story/story-data.js';
import { portraitPath } from '../ui/portrait-path.js';
import { type Point, type Power, type Role, roles, type Skill } from './contract.js';
import { COST, FleetSim, upgradeCost } from './sim.js';
import { FleetView } from './view.js';


const el = (id: string) => document.getElementById('fleet-' + id)!;
const text = (id: string, value: string | number) => {
  const node = el(id);
  if (node.textContent !== String(value)) node.textContent = String(value);
};
const label = (key: string) => t('fleet.' + key);
const systems: Power[] = ['weapons', 'shield', 'hangar', 'engines'];
const commands: Skill[] = ['barrage', 'repair', 'recall', 'emp'];
const officers = ['assault', 'repair', 'salvage'] as const;
const clock = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const recordKey = 'neonvoid.fleet.wave';

export class FleetBridge {
  private view?: FleetView;
  private sim = new FleetSim();
  private root = document.getElementById('fleet')!;
  private panel = 'command';
  private dialog = '';
  private best = 0;
  private next = 0;
  private notice = 0;
  private taps: (() => void)[] = [];
  private lastAim: Point = { x: 0, y: -45, z: 0 };
  private resetInput: () => void;
  private drives = new Map<number, HTMLElement>();
  get active() { return !!this.view; }
  get playing() { return this.active && !this.dialog; }

  constructor(private renderer: WebGLRenderer, private audio: AudioSys, private storage: Storage, private offer: (anchor: HTMLElement) => void, private ultra: () => boolean) {

    el('continue').onclick = () => this.resume();
    el('pause').onclick = () => this.show('paused');
    el('exit').onclick = () => this.close();
    el('retire').onclick = () => { this.sim.decide(true); this.show('retired'); };
    this.resetInput = this.bindLook();
    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(b => {
      b.onclick = () => this.select(b.dataset.tab!);
    });
    this.bindHelm();
    window.addEventListener('keydown', e => {
      if (!this.active || e.code !== 'Escape' || e.repeat) return;
      if (!this.dialog) this.show('paused');
      else if (this.dialog === 'paused') this.resume();
      else if (this.dialog !== 'choice') this.close();
    });
    window.addEventListener('blur', () => {
      if (this.active && !this.dialog) this.show('paused');
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.active && !this.dialog) this.show('paused');
    });
  }

  private fire(p: Point) {
    if (this.sim.fire(p.x, p.y, p.z, false)) this.audio.missile();
    this.sync();
  }

  private order(e: PointerEvent) {
    const box = this.root.getBoundingClientRect();
    const p = this.view!.aim(2 * (e.clientX - box.left) / box.width - 1, 1 - 2 * (e.clientY - box.top) / box.height, this.sim);
    if (e.button === 2) return this.fire(p);
    this.lastAim = { x: p.x, y: p.y, z: p.z };
    if ('id' in p) this.sim.focus(p.x, p.y, p.z);
    else this.sim.target = null;
    this.sync();
  }

  private bindLook() {
    const field = el('aim'), orders = el('orders'), camera = el('camera'), arrow = el('bearing');
    let pinned = false, shift = false, look = true;
    let press: PointerEvent | null = null, dragged = false, x = 0, y = 0;
    const mode = () => {
      const top = !!this.view?.overhead;
      look = !(top || pinned || shift);
      field.toggleAttribute('data-look', look);
      orders.setAttribute('aria-pressed', String(pinned || shift));
      camera.setAttribute('aria-pressed', String(top));
      arrow.style.transform = `rotate(${top ? 0 : this.view?.yaw ?? 0}rad)`;
    };
    camera.onclick = () => {
      if (this.view) this.view.overhead = !this.view.overhead;
      mode();
    };
    el('home').onclick = () => {
      if (!this.view) return;
      this.view.overhead = false;
      this.view.yaw = 0;
      this.view.pitch = 0.6;
      mode();
    };
    orders.onclick = () => { pinned = !pinned; mode(); };
    el('fire').onclick = () => this.fire(this.sim.enemies.find(e => e.id === this.sim.target) ?? this.lastAim);
    const hold = (e: KeyboardEvent) => {
      if (!this.active || this.dialog || e.key !== 'Shift') return;
      shift = e.shiftKey;
      mode();
    };
    window.addEventListener('keydown', hold);
    window.addEventListener('keyup', hold);
    field.oncontextmenu = e => e.preventDefault();
    field.onpointerdown = e => {
      if (this.dialog || press || (e.button !== 0 && e.button !== 2)) return;
      press = e;
      x = e.clientX;
      y = e.clientY;
      dragged = false;
      field.setPointerCapture(e.pointerId);
    };
    field.onpointermove = e => {
      if (this.dialog || !this.view || !press || press.pointerId !== e.pointerId) return;
      dragged ||= Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) > 6;
      if (!dragged || (press.pointerType === 'mouse' && press.button !== 2)) return;
      const dx = e.clientX - x;
      const dy = e.clientY - y;
      x = e.clientX;
      y = e.clientY;
      if (!look) return;
      this.view.orbit(dx / innerWidth, dy / innerHeight);
      arrow.style.transform = `rotate(${this.view.yaw}rad)`;
    };
    field.onpointerup = e => {
      if (press?.pointerId !== e.pointerId) return;
      dragged ||= Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) > 6 || e.button !== press.button;
      press = null;
      if (!dragged && !this.dialog && document.elementFromPoint(e.clientX,e.clientY) === field) this.order(e);
    };
    field.onpointercancel = field.onlostpointercapture = e => { if (press?.pointerId === e.pointerId) press = null; };
    return () => {
      if (press && field.hasPointerCapture(press.pointerId)) field.releasePointerCapture(press.pointerId);
      for (const [id, b] of this.drives) if (b.hasPointerCapture(id)) b.releasePointerCapture(id);
      this.drives.clear();
      press = null;
      pinned = shift = false;
      mode();
    };
  }

  private bindHelm() {
    const camera = el('camera');
    window.addEventListener('keydown', e => {
      if (!this.active || this.dialog || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.code === 'KeyV') camera.click();
      if (e.code === 'KeyR') el('home').click();
      if (/^Key[WASDQE]$/.test(e.code)) this.sim.keys.add(e.code);
    });
    window.addEventListener('keyup', e => { this.sim.keys.delete(e.code); });
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-drive]')) {
      b.onpointerdown = e => {
        if (this.dialog || e.button !== 0) return;
        b.setPointerCapture(e.pointerId);
        this.drives.set(e.pointerId, b);
        this.sim.keys.add(b.dataset.drive!);
      };
      b.onlostpointercapture = e => {
        if (this.drives.delete(e.pointerId)) this.sim.keys.delete(b.dataset.drive!);
      };
    }
  }

  open() {
    this.audio.ensure();
    this.view = new FleetView(this.renderer, this.ultra);
    this.lastAim = { x: 0, y: -45, z: 0 };
    this.sim = new FleetSim();
    try { this.best = Number(this.storage.getItem(recordKey)) || this.best; } catch { /* Keep session best. */ }
    document.getElementById('menu')!.classList.add('hidden');
    this.root.hidden = false;
    this.select('command');
    this.show('brief');
  }

  private close() {
    this.resetInput();
    this.view?.dispose();
    this.view = undefined;
    this.root.hidden = true;
    document.getElementById('menu')!.classList.remove('hidden');
    document.getElementById('btn-fleet')!.focus();
  }

  private show(key: string) {
    this.dialog = key;
    if (key === 'paused') this.offer(el('best'));
    else el('modal').querySelector('#quality-offer')?.classList.add('hidden');
    this.resetInput();
    this.sim.keys.clear();
    el('helm').hidden = !!key;
    const s = this.sim;
    el('modal').hidden = !key;
    for (const bar of this.root.querySelectorAll<HTMLElement>('header,footer')) bar.inert = !!key;
    if (!key) { el('pause').focus({preventScroll:true}); return; }
    text('heading', label(key));
    text('info', key === 'brief' ? label('help') : t('fleet.result', { w: s.wave, k: s.kills, time: clock(s.time) }));
    text('best', t('fleet.record', { n: this.best }));
    text('continue', label(({ brief:'start', paused:'resume', choice:'stay' } as Record<string,string>)[key] || 'retry'));
    el('retire').hidden = key !== 'choice';
    el('exit').hidden = key === 'choice';
    el('continue').focus({ preventScroll: true });
    this.sync();
  }

  private resume() {
    if (this.dialog === 'choice') this.sim.decide(false);
    else if (this.sim.status !== 'running') {
      this.sim = new FleetSim();
      this.lastAim = { x: 0, y: -45, z: 0 };
      el('home').click();
      this.select('command');
    }
    this.show('');
  }

  private select(key: string) {
    this.panel = key;
    this.notice = 0;
    this.root.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.tab === key));
    });
    const actions = el('actions');
    actions.replaceChildren();
    this.taps = [];
    const keys = key === 'command' ? commands : key === 'build' ? roles : systems;
    keys.forEach((k,i) => {
      const b = document.createElement('button');
      if (key === 'command' && i < 3) {
        const img = document.createElement('img');
        img.alt = '';
        img.src = portraitPath(getCompanionVoicePack(officers[i]).portrait.neutral!);
        b.append(img);
      }
      const sub = document.createElement('small');
      b.append(label(k), sub);
      b.onclick = () => this.act(k);
      actions.append(b);
      this.taps.push(() => {
        const value = this.detail(k);
        if (sub.textContent !== value) sub.textContent = value;
      });
    });
    this.sync();
  }

  private detail(k: string) {
    const s = this.sim;
    if (this.panel === 'build') return COST[k as Role] + ' · ×' + s.allies.filter(a => a.kind === k).length;
    if (this.panel === 'power') return s.power[k as Power] + '%';
    if (this.panel === 'upgrade') {
      const lv = s.upgrades[k as Power];
      return 'Lv.' + lv + ' · ' + (Number.isFinite(upgradeCost(lv)) ? upgradeCost(lv) : label('max'));
    }
    return this.cooldown(k as Skill);
  }

  private cooldown(k: Skill | 'main') {
    const n = this.sim.cooldown[k];
    return n > 0 ? Math.ceil(n) + 's' : label('ready');
  }

  private act(k: string) {
    const s = this.sim;
    let error = '';
    if (this.panel === 'command') {
      if (!s.use(k as Skill)) return;
      this.audio.nova();
    } else if (this.panel === 'power') s.allocate(k as Power);
    else if (this.panel === 'upgrade') {
      if (!s.upgrade(k as Power)) error = s.upgrades[k as Power] >= 5 ? 'max' : 'short';
    } else if (!s.build(k as Role)) error = s.allies.length >= s.capacity ? 'full' : 'short';
    if (!error) this.audio.pickup();
    this.notice = error ? 1.6 : 0;
    if (error) text('hint', label(error));
    this.sync();
  }

  private sync() {
    const s = this.sim;
    text('wave', t('fleet.wave', {n:s.wave}));
    text('clock', clock(s.time) + ' · ×' + s.kills);
    text('hull', Math.ceil(s.hull));
    text('shield', Math.ceil(s.shield));
    text('alloy', Math.floor(s.alloy));
    text('tech', s.tech);
    text('wings', s.allies.length + '/' + s.capacity);
    text('gun', this.cooldown('main'));
    const v = s.velocity;
    text('speed', Math.round(Math.hypot(v.x,v.y,v.z)) + ' m/s · ↕ ' + Math.round(s.position.z) + ' m');
    const boss = s.enemies.find(e => e.boss);
    text('boss', boss ? label('boss' + boss.boss) + ' ' + Math.ceil(100 * boss.hp / boss.maxHp) + '%' : '');
    if (this.notice <= 0) text('hint', (this.panel === 'command' ? '' : '×0.35 · ') + label(this.panel+'Hint'));
    for (const fn of this.taps) fn();
  }

  frame(raw: number) {
    const dt = Math.min(0.15, raw);
    const s = this.sim;
    if (!this.dialog) {
      let time = dt * (this.panel === 'command' ? 1 : 0.35);
      while (time > 0) {
        const step = Math.min(time, 1/60);
        s.step(step);
        time -= step;
      }
      if (s.wave > this.best) {
        this.best = s.wave;
        try { this.storage.setItem(recordKey, String(this.best)); } catch { /* Keep flying without storage. */ }
      }
      if (s.status !== 'running') this.show(s.status);
      this.next -= dt;
      this.notice -= dt;
      if (this.next <= 0) { this.sync(); this.next = 0.15; }
    }
    this.view?.render(s, this.dialog ? 0 : dt);
  }
}
