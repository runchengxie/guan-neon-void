import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Input } from './input.js';
import { TouchControls } from './touch-controls.js';

function makeEl() {
  const listeners: Record<string, any[]> = {};
  const classes = new Set<string>();
  const style: Record<string, any> = {};
  style.setProperty = (key: string, value: string) => { style[key] = value; };
  return {
    style,
    dataset: {},
    classList: {
      add: (c: any) => classes.add(c),
      remove: (c: any) => classes.delete(c),
      toggle: (c: any, on: any) => {
        if (on === undefined) {
          if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        } else if (on) {
          classes.add(c);
        } else {
          classes.delete(c);
        }
      },
      contains: (c: any) => classes.has(c),
    },
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
    setAttribute: vi.fn(),
    addEventListener: (t: any, fn: any) => {
      if (!listeners[t]) listeners[t] = [];
      listeners[t].push(fn);
    },
    removeEventListener: () => {},
    appendChild: vi.fn(),
    append: vi.fn(),
    remove: vi.fn(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    dispatch: (t: any, ev: any) => {
      (listeners[t] || []).forEach((fn: any) => { fn(ev); });
    },
  };
}

function makeDoc() {
  return {
    createElement: () => makeEl(),
    body: makeEl(),
  };
}

let originalWindow: any;
let originalDocument: any;
let wnd: any;
let doc: any;
let input: any;
let ctx: any;

beforeEach(() => {
  originalWindow = globalThis.window;
  originalDocument = globalThis.document;
  wnd = new EventTarget();
  doc = new EventTarget();
  (doc as any).pointerLockElement = null;
  (doc as any).exitPointerLock = vi.fn();
  globalThis.window = wnd;
  globalThis.document = doc;

  input = new Input({ requestPointerLock: vi.fn() } as any);
  ctx = {
    input,
    game: { state: 'playing', hi: 0, score: 0, kills: 0 },
    player: {
      dead: false, weapon: 'pulse', target: null, missiles: 3, energy: 100,
      dashCd: 0, dashCdMax: 1, novaCd: 0, novaCdMax: 1, flareCd: 0, flareCdMax: 1,
      setWeapon: vi.fn((weapon) => { ctx.player.weapon = weapon; }),
    },
    settings: { companionMode: 'assault' },
    story: { enabled: true },
    companion: { repairT: 0 },
  };
});

afterEach(() => {
  input.destroy();
  globalThis.window = originalWindow;
  globalThis.document = originalDocument;
  vi.restoreAllMocks();
});

describe('TouchControls joystick', () => {
  it('steers on pointerdown/move and recenters on pointerup', () => {
    const tc = new TouchControls(ctx, { documentRef: makeDoc() as any, settings: { sensitivity: 1, alwaysFire: false } });
    tc.enable();
    const stick: any = tc.stick;
    const ev = (type?: any, id?: any, x?: any, y?: any) => stick.dispatch(type, { pointerId: id, clientX: x, clientY: y, preventDefault() {} });

    ev('pointerdown', 1, 75, 25);
    expect(tc.stickId).toBe(1);
    expect(tc.axisX).toBeCloseTo(0.5); // dx 25 / radius 50
    expect(tc.axisY).toBeCloseTo(-0.5); // dy -25 / radius 50

    ev('pointermove', 1, 50, 120); // past the bottom edge -> clamped
    expect(tc.axisX).toBeCloseTo(0);
    expect(tc.axisY).toBeCloseTo(1);

    ev('pointerup', 1);
    expect(tc.stickId).toBeNull();
    expect(tc.axisX).toBe(0);
    expect(tc.axisY).toBe(0);
  });

  it('releases when the gesture is cancelled (e.g. browser swipe)', () => {
    const tc = new TouchControls(ctx, { documentRef: makeDoc() as any, settings: { sensitivity: 1, alwaysFire: false } });
    tc.enable();
    const stick: any = tc.stick;

    stick.dispatch('pointerdown', { pointerId: 2, clientX: 80, clientY: 20, preventDefault() {} });
    expect(tc.axisX).not.toBe(0);

    // a scroll/pinch gesture cancels the active pointer instead of lifting it
    stick.dispatch('pointercancel', { pointerId: 2 });
    expect(tc.stickId).toBeNull();
    expect(tc.axisX).toBe(0);
    expect(tc.axisY).toBe(0);
  });

  it('ignores pointerup from a pointer it never captured', () => {
    const tc = new TouchControls(ctx, { documentRef: makeDoc() as any, settings: { sensitivity: 1, alwaysFire: false } });
    tc.enable();
    const stick: any = tc.stick;

    stick.dispatch('pointerdown', { pointerId: 3, clientX: 70, clientY: 30, preventDefault() {} });
    stick.dispatch('pointerup', { pointerId: 999 }); // unrelated finger lifts
    expect(tc.stickId).toBe(3);
    expect(tc.axisX).not.toBe(0);
  });

  it('releases the pointer capture on lift', () => {
    const tc = new TouchControls(ctx, { documentRef: makeDoc() as any, settings: { sensitivity: 1, alwaysFire: false } });
    tc.enable();
    const stick: any = tc.stick;

    stick.dispatch('pointerdown', { pointerId: 4, clientX: 70, clientY: 30, preventDefault() {} });
    stick.dispatch('pointerup', { pointerId: 4 });
    expect(stick.releasePointerCapture).toHaveBeenCalledWith(4);
  });
});

describe('TouchControls preferences', () => {
  it('applies handedness, button scale and opacity to the live touch layout', () => {
    const documentRef: any = makeDoc();
    const settings = {
      sensitivity: 1,
      alwaysFire: false,
      touchHand: 'left' as 'left' | 'right',
      touchButtonScale: 1.15,
      touchButtonOpacity: 0.6,
    };
    const tc = new TouchControls(ctx, { documentRef, settings });
    tc.enable();

    expect(documentRef.body.dataset.touchHand).toBe('left');
    expect(documentRef.body.style['--touch-button-scale']).toBe('1.15');
    expect(documentRef.body.style['--touch-control-opacity']).toBe('0.6');

    settings.touchHand = 'right';
    settings.touchButtonScale = 0.85;
    settings.touchButtonOpacity = 1;
    tc.applyPreferences();
    expect(documentRef.body.dataset.touchHand).toBe('right');
    expect(documentRef.body.style['--touch-button-scale']).toBe('0.85');
    expect(documentRef.body.style['--touch-control-opacity']).toBe('1');
  });
});

describe('TouchControls buttons', () => {
  it('presses and releases the mapped key', () => {
    const tc = new TouchControls(ctx, { documentRef: makeDoc() as any, settings: { sensitivity: 1, alwaysFire: false } });
    tc.enable();
    const dash: any = tc.btns.dash; // maps to KeySpace

    dash.dispatch('pointerdown', { pointerId: 5, preventDefault() {} });
    expect(input.down('Space')).toBe(true);

    dash.dispatch('pointerup', { pointerId: 5 });
    expect(input.down('Space')).toBe(false);
    expect(dash.releasePointerCapture).toHaveBeenCalledWith(5);
  });

  it('clears the key if the press is cancelled mid-hold', () => {
    const tc = new TouchControls(ctx, { documentRef: makeDoc() as any, settings: { sensitivity: 1, alwaysFire: false } });
    tc.enable();
    const dash: any = tc.btns.dash;

    dash.dispatch('pointerdown', { pointerId: 6, preventDefault() {} });
    expect(input.down('Space')).toBe(true);
    dash.dispatch('pointercancel', { pointerId: 6 });
    expect(input.down('Space')).toBe(false);
  });

  it('keeps the key held while a second finger still touches the button', () => {
    const tc = new TouchControls(ctx, { documentRef: makeDoc() as any, settings: { sensitivity: 1, alwaysFire: false } });
    tc.enable();
    const dash: any = tc.btns.dash;

    dash.dispatch('pointerdown', { pointerId: 7, preventDefault() {} });
    dash.dispatch('pointerdown', { pointerId: 8, preventDefault() {} });
    dash.dispatch('pointerup', { pointerId: 7 }); // first finger lifts
    expect(input.down('Space')).toBe(true); // still held by finger 8
    dash.dispatch('pointerup', { pointerId: 8 });
    expect(input.down('Space')).toBe(false);
  });

  it('cycles the AI incarnation on a short tap', () => {
    const onCompanionMode = vi.fn();
    const settings = { sensitivity: 1, alwaysFire: false, companionMode: 'assault' as const };
    const tc = new TouchControls(ctx, { documentRef: makeDoc() as any, settings, onCompanionMode });
    tc.enable();
    const ai: any = tc.companionSelector.button;

    ai.dispatch('pointerdown', {
      pointerId: 9, clientX: 50, clientY: 50, preventDefault() {},
    });
    ai.dispatch('pointerup', { pointerId: 9 });

    expect(onCompanionMode).toHaveBeenCalledWith('repair');
    expect(settings.companionMode).toBe('repair');
  });

  it('opens the AI selector on hold and pauses the slowdown after choosing', () => {
    const onCompanionMode = vi.fn();
    const settings = { sensitivity: 1, alwaysFire: false, companionMode: 'assault' as const };
    const tc = new TouchControls(ctx, { documentRef: makeDoc() as any, settings, onCompanionMode });
    tc.enable();
    const ai: any = tc.companionSelector.button;

    ai.dispatch('pointerdown', {
      pointerId: 10, clientX: 50, clientY: 50, preventDefault() {},
    });
    tc.update(0.33);
    expect(tc.gameplayTimeScale).toBe(0.4);
    expect(tc.companionSelector.menu.classList.contains('hidden')).toBe(false);

    (tc.companionSelector.options.salvage as any).dispatch('pointerdown', {
      preventDefault() {}, stopPropagation() {},
    });
    expect(onCompanionMode).toHaveBeenCalledWith('salvage');
    expect(settings.companionMode).toBe('salvage');
    expect(tc.gameplayTimeScale).toBe(1);
  });

  it('selects missiles on a short chip tap without firing', () => {
    const tc = new TouchControls(ctx, { documentRef: makeDoc() as any });
    tc.enable();
    const missile: any = makeEl();
    tc.bindWeaponChip(missile, 'missile');

    missile.dispatch('pointerdown', { pointerId: 11, preventDefault() {} });
    missile.dispatch('pointerup', { pointerId: 11 });

    expect(ctx.player.setWeapon).toHaveBeenCalledWith('missile');
    expect(input.btn(2)).toBe(false);
  });

  it('holds the missile chip for quick fire and releases cleanly', () => {
    const tc = new TouchControls(ctx, { documentRef: makeDoc() as any });
    tc.enable();
    const missile: any = makeEl();
    tc.bindWeaponChip(missile, 'missile');

    missile.dispatch('pointerdown', { pointerId: 12, preventDefault() {} });
    tc.update(0.27);
    expect(input.btn(2)).toBe(true);
    expect(ctx.player.setWeapon).not.toHaveBeenCalled();

    missile.dispatch('pointerup', { pointerId: 12 });
    expect(input.btn(2)).toBe(false);
    expect(ctx.player.setWeapon).not.toHaveBeenCalled();
  });

  it('clears an open AI selector and quick-missile hold when play pauses', () => {
    const settings = { sensitivity: 1, alwaysFire: false, companionMode: 'assault' as const };
    const tc = new TouchControls(ctx, { documentRef: makeDoc() as any, settings });
    tc.enable();
    const ai: any = tc.companionSelector.button;
    const missile: any = makeEl();
    tc.bindWeaponChip(missile, 'missile');

    ai.dispatch('pointerdown', {
      pointerId: 13, clientX: 50, clientY: 50, preventDefault() {},
    });
    missile.dispatch('pointerdown', { pointerId: 14, preventDefault() {} });
    tc.update(0.33);
    expect(tc.gameplayTimeScale).toBe(0.4);
    expect(input.btn(2)).toBe(true);

    ctx.game.state = 'paused';
    tc.update(0.01);
    expect(tc.gameplayTimeScale).toBe(1);
    expect(input.btn(2)).toBe(false);
  });
});
