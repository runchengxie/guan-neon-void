import { describe, expect, it, vi } from 'vitest';
import { TouchWingmanSelector } from './touch-wingman-selector.js';
import type { WingmanMode } from './types/settings.js';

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
      (listeners[type] ||= []).push(listener);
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

describe('TouchWingmanSelector', () => {
  it('calls the runtime owner before mirroring the shared setting', () => {
    const settings: { wingmanMode: WingmanMode } = { wingmanMode: 'assault' };
    const ctx = {
      settings,
      game: { state: 'playing' },
      story: { enabled: true },
      wingman: { alive: true, respawnT: 0, repairT: 0, mode: 'assault' },
    } as any;
    const onMode = vi.fn((mode: WingmanMode) => {
      expect(settings.wingmanMode).toBe('assault');
      settings.wingmanMode = mode;
      ctx.wingman.mode = mode;
    });
    const selector = new TouchWingmanSelector(ctx, makeDocument(), settings, onMode);
    const root = makeElement();
    const cluster = makeElement();
    selector.build(root as any, cluster as any);

    const button = selector.button as any;
    button.dispatch('pointerdown', {
      pointerId: 1,
      clientX: 50,
      clientY: 50,
      preventDefault() {},
    });
    button.dispatch('pointerup', { pointerId: 1 });

    expect(onMode).toHaveBeenCalledWith('repair');
    expect(settings.wingmanMode).toBe('repair');
    expect(ctx.wingman.mode).toBe('repair');
  });
});
