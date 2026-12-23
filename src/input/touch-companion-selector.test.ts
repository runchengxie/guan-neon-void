import { describe, expect, it, vi } from 'vitest';
import type { CompanionMode } from '../types/settings.js';
import { TouchCompanionSelector } from './touch-companion-selector.js';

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
    addEventListener: (type: string, listener: (event: any) => void) => {
      const typeListeners = listeners[type] ?? [];
      typeListeners.push(listener);
      listeners[type] = typeListeners;
    },
    dispatch(type: string, event: any) {
      for (const listener of listeners[type] || []) listener(event);
    },
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
  };
}

function makeDocument() {
  return {
    createElement: () => makeElement(),
  } as unknown as Document;
}

function tap(selector: TouchCompanionSelector): void {
  const button = selector.button as any;
  button.dispatch('pointerdown', {
    pointerId: 1,
    clientX: 50,
    clientY: 50,
    preventDefault() {},
  });
  button.dispatch('pointerup', { pointerId: 1 });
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
    companion: { alive: true, respawnT: 0, repairT: 0, mode: runtimeMode, setMode },
  };
  const onMode = vi.fn((mode: CompanionMode) => {
    settings.companionMode = mode;
  });
  const selector = new TouchCompanionSelector(ctx, makeDocument(), settings, onMode);
  selector.build(makeElement() as any, makeElement() as any);
  return { ctx, onMode, selector, setMode, settings };
}

describe('TouchCompanionSelector', () => {
  it('applies the live runtime switch before persisting the setting', () => {
    const { ctx, onMode, selector, setMode, settings } = buildSelector('assault', 'assault');

    tap(selector);

    expect(setMode).toHaveBeenCalledWith('repair', { announce: true });
    expect(onMode).toHaveBeenCalledWith('repair');
    expect(settings.companionMode).toBe('repair');
    expect(ctx.companion.mode).toBe('repair');
  });

  it('uses the live incarnation when saved settings are stale', () => {
    const { ctx, selector, setMode, settings } = buildSelector('repair', 'assault');

    tap(selector);

    // The runtime was assault, so the next incarnation must be repair. Reading the
    // stale setting would incorrectly skip ahead to salvage and keep the bug alive.
    expect(setMode).toHaveBeenCalledWith('repair', { announce: true });
    expect(ctx.companion.mode).toBe('repair');
    expect(settings.companionMode).toBe('repair');
    expect(selector.button.dataset.mode).toBe('repair');
  });
});
