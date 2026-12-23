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
      .mockRejectedValueOnce(new DOMException('unsupported option', 'NotSupportedError'))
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

function leave(reason: string, input: Input) {
  if (reason === 'hidden') {
    documentTarget.hidden = true;
    documentTarget.dispatchEvent(new Event('visibilitychange'));
  } else if (reason === 'destroy') input.destroy();
  else if (reason === 'unlock') input.unlock();
  else if (reason === 'Escape') windowTarget.dispatchEvent(makeEvent('keydown', { code: 'Escape' }));
  else windowTarget.dispatchEvent(new Event(reason));
}

describe('pointer lock lifecycle', () => {
  it.each(['blur', 'hidden', 'pagehide', 'destroy', 'Escape', 'unlock'])('releases and clears held controls on %s', reason => {
    const input = new Input(dom);
    const change = vi.fn();
    input.onLockChange = change;
    input.lock();
    windowTarget.dispatchEvent(makeEvent('keydown', { code: 'KeyW' }));
    documentTarget.dispatchEvent(makeEvent('mousedown', { button: 0 }));
    documentTarget.dispatchEvent(makeEvent('mousemove', { movementX: 3, movementY: 4 }));
    leave(reason, input);
    documentTarget.dispatchEvent(new Event('pointerlockchange'));
    expect(documentTarget.exitPointerLock).toHaveBeenCalledTimes(1);
    expect(input.down('KeyW')).toBe(false);
    expect(input.btnPressed(0)).toBe(false);
    expect(input.consumeMouse()).toEqual({ dx: 0, dy: 0 });
    expect(change.mock.calls).toEqual(['destroy', 'unlock'].includes(reason) ? [[true]] : [[true], [false]]);
    input.destroy();
  });

  it('never releases a different element or requests while unfocused', () => {
    const input = new Input(dom);
    documentTarget.pointerLockElement = {};
    documentTarget.hasFocus = () => false;
    input.lock();
    windowTarget.dispatchEvent(new Event('blur'));
    input.destroy();
    expect(dom.requestPointerLock).not.toHaveBeenCalled();
    expect(documentTarget.exitPointerLock).not.toHaveBeenCalled();
  });

  it.each(['NotAllowedError', 'SecurityError', 'AbortError', 'UnknownError'])('does not retry %s', async name => {
    const input = new Input(dom);
    input.onLockChange = vi.fn();
    dom.requestPointerLock.mockRejectedValueOnce(new DOMException('declined', name));
    input.lock();
    await Promise.resolve();
    expect(dom.requestPointerLock).toHaveBeenCalledTimes(1);
    expect(input.onLockChange).toHaveBeenCalledWith(false);
    input.destroy();
  });

  it.each(['blur', 'hidden', 'pagehide', 'destroy', 'Escape', 'unlock'])('discards a delayed raw-input fallback after %s', async reason => {
    const input = new Input(dom);
    dom.requestPointerLock.mockRejectedValueOnce(new DOMException('raw', 'NotSupportedError'));
    input.lock();
    leave(reason, input);
    await Promise.resolve();
    expect(dom.requestPointerLock).toHaveBeenCalledTimes(1);
    input.destroy();
  });

  it.each(['blur', 'hidden', 'pagehide', 'destroy', 'Escape', 'unlock'])('rejects late grants after %s without resuming', async reason => {
    const input = new Input(dom);
    const change = vi.fn();
    input.onLockChange = change;
    let grant!: () => void;
    dom.requestPointerLock.mockReturnValueOnce(new Promise<void>(resolve => { grant = resolve; }));
    input.lock();
    leave(reason, input);
    windowTarget.dispatchEvent(new Event('focus'));
    documentTarget.pointerLockElement = dom;
    grant();
    await Promise.resolve();
    documentTarget.dispatchEvent(new Event('pointerlockchange'));
    expect(documentTarget.exitPointerLock).toHaveBeenCalledTimes(1);
    expect(change.mock.calls).toEqual(['destroy', 'unlock'].includes(reason) ? [] : [[false]]);
    input.destroy();
  });

  it('exits a late event-only grant after destroy', () => {
    const input = new Input(dom);
    dom.requestPointerLock.mockReturnValueOnce(undefined);
    input.lock();
    input.destroy();
    documentTarget.pointerLockElement = dom;
    documentTarget.dispatchEvent(new Event('pointerlockchange'));
    expect(documentTarget.exitPointerLock).toHaveBeenCalledOnce();
  });
});

describe('pointer lock timing', () => {
  it('leaves Escape to an open picker but still lets a pilot cancel a pending resume', () => {
    let picker = true;
    const input = new Input(dom, event => !picker || event.code !== 'Escape');
    input.lock();
    windowTarget.dispatchEvent(makeEvent('keydown', { code: 'Escape' }));
    expect(input.locked).toBe(true);
    picker = false;
    windowTarget.dispatchEvent(makeEvent('keydown', { code: 'Escape' }));
    expect(input.locked).toBe(false);
    picker = true;
    dom.requestPointerLock.mockImplementationOnce(() => undefined);
    input.lock();
    windowTarget.dispatchEvent(makeEvent('keydown', { code: 'Escape' }));
    documentTarget.pointerLockElement = dom;
    documentTarget.dispatchEvent(new Event('pointerlockchange'));
    expect(documentTarget.pointerLockElement).toBeNull();
    input.destroy();
  });

  it('accepts a foreground grant only once and waits for an explicit resume after Escape', () => {
    const input = new Input(dom);
    const change = vi.fn();
    input.onLockChange = change;
    input.lock();
    documentTarget.dispatchEvent(new Event('pointerlockchange'));
    documentTarget.pointerLockElement = null;
    documentTarget.dispatchEvent(new Event('pointerlockchange'));
    windowTarget.dispatchEvent(new Event('focus'));
    expect(dom.requestPointerLock).toHaveBeenCalledOnce();
    expect(change.mock.calls).toEqual([[true], [false]]);
    input.lock();
    expect(change.mock.calls).toEqual([[true], [false], [true]]);
    input.destroy();
  });

  it('does not retry a synchronous permissions failure', () => {
    const input = new Input(dom);
    input.onLockChange = vi.fn();
    dom.requestPointerLock.mockImplementationOnce(() => { throw new DOMException('denied', 'SecurityError'); });
    input.lock();
    expect(dom.requestPointerLock).toHaveBeenCalledOnce();
    expect(input.onLockChange).toHaveBeenCalledWith(false);
    input.destroy();
  });

  it('waits for the old grant to settle before accepting a new request', async () => {
    const input = new Input(dom);
    const change = vi.fn();
    input.onLockChange = change;
    let grant!: () => void;
    dom.requestPointerLock.mockReturnValueOnce(new Promise<void>(resolve => { grant = resolve; }));
    input.lock();
    windowTarget.dispatchEvent(new Event('blur'));
    windowTarget.dispatchEvent(new Event('focus'));
    input.lock();
    expect(dom.requestPointerLock).toHaveBeenCalledTimes(1);
    documentTarget.pointerLockElement = dom;
    grant();
    await Promise.resolve();
    expect(documentTarget.pointerLockElement).toBeNull();
    expect(change).not.toHaveBeenCalledWith(true);
    input.lock();
    expect(input.locked).toBe(true);
    expect(change).toHaveBeenLastCalledWith(true);
    input.destroy();
  });

  it('revokes the grant when focus is lost before pointerlockchange', async () => {
    const input = new Input(dom);
    const change = vi.fn();
    input.onLockChange = change;
    dom.requestPointerLock.mockResolvedValueOnce(undefined);
    input.lock();
    documentTarget.hasFocus = () => false;
    documentTarget.pointerLockElement = dom;
    documentTarget.dispatchEvent(new Event('pointerlockchange'));
    await Promise.resolve();
    expect(documentTarget.pointerLockElement).toBeNull();
    expect(change.mock.calls).toEqual([[false]]);
    input.destroy();
  });

  it('ignores queued movement until the asynchronous exit completes', () => {
    const input = new Input(dom);
    documentTarget.exitPointerLock.mockImplementation(() => {});
    input.lock();
    windowTarget.dispatchEvent(new Event('blur'));
    windowTarget.dispatchEvent(new Event('pagehide'));
    documentTarget.dispatchEvent(makeEvent('mousemove', { movementX: 30, movementY: 20 }));
    documentTarget.dispatchEvent(makeEvent('mousedown', { button: 0 }));
    expect(input.consumeMouse()).toEqual({ dx: 0, dy: 0 });
    expect(input.btn(0)).toBe(false);
    expect(documentTarget.exitPointerLock).toHaveBeenCalledOnce();
    documentTarget.pointerLockElement = null;
    documentTarget.dispatchEvent(new Event('pointerlockchange'));
    windowTarget.dispatchEvent(new Event('pageshow'));
    expect(dom.requestPointerLock).toHaveBeenCalledTimes(1);
    input.destroy();
  });

  it('does not retry an event-only error', () => {
    const input = new Input(dom);
    input.onLockChange = vi.fn();
    dom.requestPointerLock.mockReturnValueOnce(undefined);
    input.lock();
    documentTarget.dispatchEvent(new Event('pointerlockerror'));
    expect(input.onLockChange).toHaveBeenCalledWith(false);
    expect(dom.requestPointerLock).toHaveBeenCalledOnce();
    input.destroy();
  });

  it('tries normal movement only once after a synchronous unsupported option', () => {
    const input = new Input(dom);
    input.onLockChange = vi.fn();
    dom.requestPointerLock.mockImplementation(() => { throw new DOMException('raw', 'NotSupportedError'); });
    input.lock();
    expect(dom.requestPointerLock.mock.calls).toEqual([[{ unadjustedMovement: true }], []]);
    expect(input.onLockChange).toHaveBeenCalledWith(false);
    input.destroy();
  });
});
