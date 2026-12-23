import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompanionMode } from '../types/settings.js';
import { DesktopCompanionSelector } from './desktop-companion-selector.js';

let originalWindow: any;
let windowTarget: any;

beforeEach(() => {
  originalWindow = globalThis.window;
  windowTarget = new EventTarget();
  globalThis.window = windowTarget;
});

afterEach(() => {
  globalThis.window = originalWindow;
});

function makeElement() {
  const listeners: Record<string, Array<(event: any) => void>> = {};
  const classes = new Set<string>();
  const style: Record<string, any> = {
    setProperty: vi.fn(),
  };
  return {
    style,
    dataset: {},
    classList: {
      add: (name: string) => classes.add(name),
      remove: (name: string) => classes.delete(name),
      toggle: (name: string, enabled?: boolean) => {
        if (enabled === undefined) {
          if (classes.has(name)) classes.delete(name);
          else classes.add(name);
        } else if (enabled) classes.add(name);
        else classes.delete(name);
      },
      contains: (name: string) => classes.has(name),
    },
    append: vi.fn(),
    appendChild: vi.fn(),
    setAttribute: vi.fn(),
    title: '',
    addEventListener: (type: string, listener: (event: any) => void) => {
      const typeListeners = listeners[type] ?? [];
      typeListeners.push(listener);
      listeners[type] = typeListeners;
    },
    dispatch(type: string, event: any) {
      for (const listener of listeners[type] || []) listener(event);
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
  };
}

function makeDocument() {
  return {
    createElement: () => makeElement(),
    getElementById: () => null,
  } as unknown as Document;
}

function fire(code: string, type: 'keydown' | 'keyup' = 'keydown', options: Partial<KeyboardEvent> = {}) {
  const event = new Event(type, { cancelable: true });
  Object.assign(event, { code, repeat: false }, options);
  windowTarget.dispatchEvent(event);
  return event;
}

function tapF(): void {
  fire('KeyF', 'keydown');
  fire('KeyF', 'keyup');
}

function holdF(selector: DesktopCompanionSelector): void {
  fire('KeyF', 'keydown');
  selector.update(0.35); // crosses HOLD_DELAY -> opens the picker
  fire('KeyF', 'keyup'); // release after open keeps the picker open
}

function buildSelector(settingsMode: CompanionMode, runtimeMode: CompanionMode) {
  const settings: { companionMode: CompanionMode } = { companionMode: settingsMode };
  let ctx: any;
  const setMode = vi.fn((mode: CompanionMode) => {
    ctx.companion.mode = mode;
  });
  ctx = {
    settings,
    game: { state: 'playing' },
    story: { enabled: true },
    hud: { toast: vi.fn() },
    input: { justKeys: new Set<string>(), keys: new Set<string>() },
    companion: { alive: true, respawnT: 0, repairT: 0, mode: runtimeMode, setMode },
  };
  const onMode = vi.fn((mode: CompanionMode) => {
    settings.companionMode = mode;
  });
  const selector = new DesktopCompanionSelector(ctx, makeDocument(), settings, onMode);
  selector.build(makeElement() as any);
  return { ctx, onMode, selector, setMode, settings };
}

describe('DesktopCompanionSelector', () => {
  it('explains Solo once per press without changing or slowing the game', () => {
    const { ctx, selector, onMode } = buildSelector('assault', 'assault');
    ctx.story.enabled = ctx.companion.alive = false;
    fire('KeyF');
    fire('KeyF', 'keydown', { repeat: true });
    selector.update(0.5);
    fire('KeyF', 'keyup');
    expect(ctx.hud.toast).toHaveBeenCalledTimes(1);
    expect(selector.gameplayTimeScale).toBe(1);
    expect(onMode).not.toHaveBeenCalled();
    ctx.game.state = 'paused';
    tapF();
    expect(ctx.hud.toast).toHaveBeenCalledTimes(1);
  });

  it('leaves modified F shortcuts to the browser', () => {
    const { selector, ctx, onMode } = buildSelector('assault', 'assault');
    for (const options of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(fire('KeyF', 'keydown', options).defaultPrevented).toBe(false);
      selector.update(0.4);
      fire('KeyF', 'keyup');
    }
    expect(selector.isOpen).toBe(false);
    expect(onMode).not.toHaveBeenCalled();
    expect(ctx.hud.toast).not.toHaveBeenCalled();
  });

  it('accepts a choice before releasing F without reopening or cycling twice', () => {
    const { selector, onMode } = buildSelector('assault', 'assault');
    fire('KeyF');
    selector.update(0.35);
    fire('Digit2');
    selector.update(0.35);
    fire('KeyF', 'keyup');
    expect(selector.gameplayTimeScale).toBe(1);
    expect(onMode).toHaveBeenCalledTimes(1);
    expect(onMode).toHaveBeenCalledWith('repair');
  });

  it('quick-tapping F cycles to the next live incarnation', () => {
    const { ctx, onMode, selector, setMode, settings } = buildSelector('assault', 'assault');

    tapF();

    expect(setMode).toHaveBeenCalledWith('repair', { announce: true });
    expect(onMode).toHaveBeenCalledWith('repair');
    expect(settings.companionMode).toBe('repair');
    expect(ctx.companion.mode).toBe('repair');
    expect(selector.gameplayTimeScale).toBe(1);
  });

  it('uses the live incarnation when saved settings are stale', () => {
    const { ctx, selector, setMode, settings } = buildSelector('repair', 'assault');

    tapF();

    // The runtime was assault, so the next incarnation must be repair. Reading the
    // stale setting would incorrectly skip ahead to salvage and keep the bug alive.
    expect(setMode).toHaveBeenCalledWith('repair', { announce: true });
    expect(ctx.companion.mode).toBe('repair');
    expect(settings.companionMode).toBe('repair');
    expect(selector.chip.dataset.mode).toBe('repair');
  });

  it('holding F opens the picker and slows gameplay time', () => {
    const { selector } = buildSelector('assault', 'assault');

    holdF(selector);

    expect(selector.gameplayTimeScale).toBe(0.4);
    expect(selector.menu.classList.contains('hidden')).toBe(false);
  });

  it('picking with a number key applies the direct choice and closes the picker', () => {
    const { ctx, selector, setMode, settings } = buildSelector('assault', 'assault');

    holdF(selector);
    // Simulate the game's Input listener having already registered the weapon key.
    ctx.input.justKeys.add('Digit3');
    ctx.input.keys.add('Digit3');
    fire('Digit3', 'keydown');

    expect(setMode).toHaveBeenCalledWith('salvage', { announce: true });
    expect(ctx.companion.mode).toBe('salvage');
    expect(settings.companionMode).toBe('salvage');
    expect(ctx.input.justKeys.has('Digit3')).toBe(false);
    expect(ctx.input.keys.has('Digit3')).toBe(false);
    expect(selector.gameplayTimeScale).toBe(1);
    expect(selector.menu.classList.contains('hidden')).toBe(true);
  });

  it('arrows move the highlight and Enter confirms it', () => {
    const { ctx, selector, setMode } = buildSelector('assault', 'assault');

    holdF(selector);
    fire('ArrowRight', 'keydown'); // assault -> repair
    fire('ArrowRight', 'keydown'); // repair -> salvage
    fire('Enter', 'keydown');

    expect(setMode).toHaveBeenCalledWith('salvage', { announce: true });
    expect(ctx.companion.mode).toBe('salvage');
    expect(selector.menu.classList.contains('hidden')).toBe(true);
  });

  it('Escape cancels the picker without switching', () => {
    const { ctx, selector, setMode } = buildSelector('assault', 'assault');

    holdF(selector);
    fire('Escape', 'keydown');

    expect(setMode).not.toHaveBeenCalled();
    expect(ctx.companion.mode).toBe('assault');
    expect(selector.gameplayTimeScale).toBe(1);
    expect(selector.menu.classList.contains('hidden')).toBe(true);
  });

  it('ignores F outside combat and hides the chip', () => {
    const { ctx, selector, setMode } = buildSelector('assault', 'assault');
    ctx.game.state = 'menu';

    selector.update(0.016);
    expect(selector.chip.classList.contains('hidden')).toBe(true);

    tapF();
    expect(setMode).not.toHaveBeenCalled();
  });

  it('blur cancels a pending hold', () => {
    const { ctx, selector, setMode } = buildSelector('assault', 'assault');

    fire('KeyF', 'keydown');
    windowTarget.dispatchEvent(new Event('blur'));
    selector.update(0.35); // would open the picker if the hold were still armed
    fire('KeyF', 'keyup');

    expect(selector.gameplayTimeScale).toBe(1);
    expect(setMode).not.toHaveBeenCalled();
    expect(ctx.companion.mode).toBe('assault');
  });
});
