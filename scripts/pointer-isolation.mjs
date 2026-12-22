// Even headless Chromium can confine the Windows desktop cursor. Keep the
// substitution in test documents only. Linux exercises the real browser API.
export async function isolateTestPointer(context) {
  if (process.platform !== 'win32') return;
  await context.addInitScript(() => {
    let locked = null;
    const changed = () => document.dispatchEvent(new Event('pointerlockchange'));
    Object.defineProperty(document, 'pointerLockElement', { get: () => locked });
    Object.defineProperty(Element.prototype, 'requestPointerLock', {
      value: async function () {
        locked = this;
        queueMicrotask(changed);
      },
    });
    Object.defineProperty(document, 'exitPointerLock', {
      value: () => {
        if (!locked) return;
        locked = null;
        queueMicrotask(changed);
      },
    });
  });
}
