import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Input } from './input.js';

let originalWindow: any;
let originalDocument: any;
let windowTarget: any;
let documentTarget: any;
let dom: any;

function makeEvent(type: any, properties: any = {}) {
  const event = new Event(type, { cancelable: true });
  for (const [key, value] of Object.entries(properties)) {
    Object.defineProperty(event, key, { configurable: true, value });
  }
  return event;
}

beforeEach(() => {
  originalWindow = globalThis.window;
  originalDocument = globalThis.document;

  windowTarget = new EventTarget();
  documentTarget = new EventTarget();
  documentTarget.pointerLockElement = null;
  documentTarget.exitPointerLock = vi.fn(() => {
    documentTarget.pointerLockElement = null;
    documentTarget.dispatchEvent(new Event('pointerlockchange'));
  });

  dom = {
    requestPointerLock: vi.fn(() => {
      documentTarget.pointerLockElement = dom;
      documentTarget.dispatchEvent(new Event('pointerlockchange'));
      return Promise.resolve();
    }),
  };

  globalThis.window = windowTarget;
  globalThis.document = documentTarget;
});

afterEach(() => {
  globalThis.window = originalWindow;
  globalThis.document = originalDocument;
  vi.restoreAllMocks();
});

describe('Input', () => {
  it('leaves navigation to the menu and still releases keys held before pausing', () => {
    let playing = true;
    const input = new Input(dom, () => playing);
    windowTarget.dispatchEvent(makeEvent('keydown', { code: 'KeyW' }));
    playing = false;
    windowTarget.dispatchEvent(makeEvent('keyup', { code: 'KeyW' }));
    expect(input.down('KeyW')).toBe(false);
    for (const code of ['Tab', 'Space', 'KeyE', 'KeyR']) {
      const event = makeEvent('keydown', { code });
      windowTarget.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(input.pressed(code)).toBe(false);
    }
    input.destroy();
  });

  it('tracks held keys and one-frame key presses', () => {
    const input = new Input(dom);
    const keydown = makeEvent('keydown', { code: 'Space' });

    windowTarget.dispatchEvent(keydown);
    expect(keydown.defaultPrevented).toBe(true);
    expect(input.down('Space')).toBe(true);
    expect(input.pressed('Space')).toBe(true);

    input.endFrame();
    expect(input.down('Space')).toBe(true);
    expect(input.pressed('Space')).toBe(false);

    windowTarget.dispatchEvent(makeEvent('keyup', { code: 'Space' }));
    expect(input.down('Space')).toBe(false);
    input.destroy();
  });

  it('collects pointer input only while locked', () => {
    const input = new Input(dom);

    documentTarget.dispatchEvent(makeEvent('mousemove', { movementX: 8, movementY: -3 }));
    documentTarget.dispatchEvent(makeEvent('wheel', { deltaY: 10 }));
    expect(input.consumeMouse()).toEqual({ dx: 0, dy: 0 });
    expect(input.consumeWheel()).toBe(0);

    documentTarget.pointerLockElement = dom;
    documentTarget.dispatchEvent(new Event('pointerlockchange'));
    documentTarget.dispatchEvent(makeEvent('mousemove', { movementX: 8, movementY: -3 }));
    documentTarget.dispatchEvent(makeEvent('mousedown', { button: 0 }));
    documentTarget.dispatchEvent(makeEvent('wheel', { deltaY: 10 }));

    expect(input.consumeMouse()).toEqual({ dx: 8, dy: -3 });
    expect(input.btn(0)).toBe(true);
    expect(input.btnPressed(0)).toBe(true);
    expect(input.consumeWheel()).toBe(1);
    input.destroy();
  });

  it('resets input after blur and pointer lock loss', () => {
    const input = new Input(dom);
    documentTarget.pointerLockElement = dom;
    windowTarget.dispatchEvent(makeEvent('keydown', { code: 'KeyW' }));
    documentTarget.dispatchEvent(makeEvent('mousedown', { button: 0 }));

    windowTarget.dispatchEvent(new Event('blur'));
    expect(input.down('KeyW')).toBe(false);
    expect(input.btn(0)).toBe(false);

    windowTarget.dispatchEvent(makeEvent('keydown', { code: 'KeyW' }));
    documentTarget.pointerLockElement = null;
    documentTarget.dispatchEvent(new Event('pointerlockchange'));
    expect(input.down('KeyW')).toBe(false);
    input.destroy();
  });

  it('removes event listeners when destroyed', () => {
    const input = new Input(dom);
    input.destroy();

    windowTarget.dispatchEvent(makeEvent('keydown', { code: 'KeyW' }));
    expect(input.down('KeyW')).toBe(false);
  });

  it('falls back when unadjusted pointer lock is rejected', async () => {
    const input = new Input(dom);
    dom.requestPointerLock
      .mockRejectedValueOnce(new Error('unsupported option'))
      .mockImplementationOnce(() => {
        documentTarget.pointerLockElement = dom;
        return Promise.resolve();
      });

    input.lock();
    await Promise.resolve();
    await Promise.resolve();

    expect(dom.requestPointerLock).toHaveBeenCalledTimes(2);
    expect(dom.requestPointerLock.mock.calls[0][0]).toEqual({ unadjustedMovement: true });
    expect(dom.requestPointerLock.mock.calls[1]).toEqual([]);
    input.destroy();
  });
});
