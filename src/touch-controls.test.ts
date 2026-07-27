import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Input } from './input.js';
import { TouchControls } from './touch-controls.js';

function makeEl() {
  const listeners: Record<string, any[]> = {};
  const classes = new Set<string>();
  return {
    style: {},
    classList: {
      add: (c: any) => classes.add(c),
      remove: (c: any) => classes.delete(c),
      toggle: (c: any, on: any) => {
        if (on === undefined) classes.has(c) ? classes.delete(c) : classes.add(c);
        else (on ? classes.add(c) : classes.delete(c));
      },
      contains: (c: any) => classes.has(c),
    },
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
    addEventListener: (t: any, fn: any) => {
      if (!listeners[t]) listeners[t] = [];
      listeners[t].push(fn);
    },
    removeEventListener: () => {},
    appendChild: vi.fn(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    dispatch: (t: any, ev: any) => {
      (listeners[t] || []).forEach((fn: any) => { fn(ev); });
    },
  };
}

function makeDoc() {
  return {
    createElement: () => makeEl(),
    body: { appendChild: vi.fn() },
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
    },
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
});
