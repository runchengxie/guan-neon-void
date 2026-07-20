export class Input {
  constructor(dom) {
    this.dom = dom;
    this.keys = new Set();
    this.justKeys = new Set();
    this.buttons = new Set();
    this.justButtons = new Set();
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
    this.onLockChange = null;

    window.addEventListener('keydown', (e) => {
      if (['Space', 'KeyE', 'KeyR', 'Tab'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.justKeys.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.buttons.clear(); });

    document.addEventListener('mousemove', (e) => {
      if (this.locked) {
        this.dx += e.movementX;
        this.dy += e.movementY;
      }
    });
    document.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (!this.buttons.has(e.button)) this.justButtons.add(e.button);
      this.buttons.add(e.button);
    });
    document.addEventListener('mouseup', (e) => this.buttons.delete(e.button));
    document.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('pointerlockchange', () => {
      if (this.onLockChange) this.onLockChange(this.locked);
    });
  }

  get locked() {
    return document.pointerLockElement === this.dom;
  }

  lock() {
    if (!this.locked) {
      const p = this.dom.requestPointerLock({ unadjustedMovement: true });
      // some browsers return a promise which may reject (e.g. headless) - ignore
      if (p && p.catch) p.catch(() => { try { this.dom.requestPointerLock(); } catch (_) { /* ignore */ } });
    }
  }

  unlock() {
    if (this.locked) document.exitPointerLock();
  }

  down(code) { return this.keys.has(code); }
  pressed(code) { return this.justKeys.has(code); }
  btn(b) { return this.buttons.has(b); }
  btnPressed(b) { return this.justButtons.has(b); }

  consumeMouse() {
    const r = { dx: this.dx, dy: this.dy };
    this.dx = 0;
    this.dy = 0;
    return r;
  }

  consumeWheel() {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }

  // call at the very end of each frame
  endFrame() {
    this.justKeys.clear();
    this.justButtons.clear();
  }
}
