export class Input {
  dom: HTMLElement;
  keys: Set<string>;
  justKeys: Set<string>;
  buttons: Set<number>;
  justButtons: Set<number>;
  dx: number;
  dy: number;
  wheel: number;
  onLockChange: ((locked: boolean) => void) | null;
  private requestId = 0;
  private phase: 'idle' | 'requesting' | 'locked' | 'released' = 'idle';
  private suspended = false;
  private destroyed = false;
  private pending: 'legacy' | 'promise' | null = null;
  private exiting = false;
  handlers: {
    keydown: (event: KeyboardEvent) => void;
    keyup: (event: KeyboardEvent) => void;
    blur: () => void;
    focus: () => void;
    visibilitychange: () => void;
    pointerlockerror: () => void;
    mousemove: (event: MouseEvent) => void;
    mousedown: (event: MouseEvent) => void;
    mouseup: (event: MouseEvent) => void;
    wheel: (event: WheelEvent) => void;
    contextmenu: (event: Event) => void;
    pointerlockchange: () => void;
  };

  constructor(dom: HTMLElement, captureKeys: (event: KeyboardEvent) => boolean = () => true) {
    this.dom = dom;
    this.keys = new Set();
    this.justKeys = new Set();
    this.buttons = new Set();
    this.justButtons = new Set();
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
    this.onLockChange = null;

    this.handlers = {
      keydown: (event) => {
        // A paused pilot can cancel a resume before the browser grants it.
        if (!captureKeys(event) && !(event.code === 'Escape' && this.phase === 'requesting')) return;
        if (event.code === 'Escape' && (this.phase === 'requesting' || this.locked)) {
          this.release(true);
          return;
        }
        if (['Space', 'KeyE', 'KeyR', 'Tab'].includes(event.code)) event.preventDefault();
        if (!this.keys.has(event.code)) this.justKeys.add(event.code);
        this.keys.add(event.code);
      },
      keyup: (event) => this.keys.delete(event.code),
      blur: () => {
        this.suspended = true;
        this.release(true);
      },
      focus: () => { this.suspended = false; },
      visibilitychange: () => {
        if (document.hidden || document.visibilityState === 'hidden') this.release(true);
      },
      mousemove: (event) => {
        if (!this.locked) return;
        this.dx += event.movementX;
        this.dy += event.movementY;
      },
      mousedown: (event) => {
        if (!this.locked) return;
        if (!this.buttons.has(event.button)) this.justButtons.add(event.button);
        this.buttons.add(event.button);
      },
      mouseup: (event) => this.buttons.delete(event.button),
      wheel: (event) => {
        if (this.locked) this.wheel += Math.sign(event.deltaY);
      },
      contextmenu: (event) => {
        if (this.locked) event.preventDefault();
      },
      pointerlockchange: () => this.lockChanged(),
      pointerlockerror: () => {
        // Promise-based APIs report the actual error in the rejection handler.
        if (this.pending === 'legacy') {
          this.finishLegacyRequest();
          this.release(true);
        }
      },
    };

    window.addEventListener('keydown', this.handlers.keydown);
    window.addEventListener('keyup', this.handlers.keyup);
    window.addEventListener('blur', this.handlers.blur);
    window.addEventListener('focus', this.handlers.focus);
    window.addEventListener('pagehide', this.handlers.blur);
    window.addEventListener('pageshow', this.handlers.focus);
    document.addEventListener('visibilitychange', this.handlers.visibilitychange);
    document.addEventListener('mousemove', this.handlers.mousemove);
    document.addEventListener('mousedown', this.handlers.mousedown);
    document.addEventListener('mouseup', this.handlers.mouseup);
    document.addEventListener('wheel', this.handlers.wheel, { passive: true });
    document.addEventListener('contextmenu', this.handlers.contextmenu);
    document.addEventListener('pointerlockchange', this.handlers.pointerlockchange);
    document.addEventListener('pointerlockerror', this.handlers.pointerlockerror);
  }

  get locked(): boolean {
    return this.phase !== 'released' && document.pointerLockElement === this.dom;
  }

  private foreground() {
    return !this.destroyed && !this.suspended && !document.hidden
      && document.visibilityState !== 'hidden' && document.hasFocus?.() !== false;
  }

  private lockChanged() {
    this.finishLegacyRequest();
    if (document.pointerLockElement !== this.dom) {
      this.exiting = false;
      this.release(true);
    } else if (!this.foreground() || this.phase === 'released') {
      this.release(true);
    } else if (this.phase !== 'locked') {
      this.phase = 'locked';
      this.onLockChange?.(true);
    }
  }

  private release(notify: boolean) {
    const active = this.phase === 'requesting' || this.phase === 'locked';
    this.phase = 'released';
    this.reset();
    if (document.pointerLockElement === this.dom && !this.exiting) {
      this.exiting = true;
      document.exitPointerLock();
    }
    if (active && notify) this.onLockChange?.(false);
  }

  lock() {
    if (this.destroyed || this.locked || this.phase === 'requesting') return;
    // A late grant carries no request ID. Never accept a second request while
    // a cancelled one can still produce a pointerlockchange for this canvas.
    if (!this.foreground() || this.pending || document.pointerLockElement) {
      this.onLockChange?.(false);
      return;
    }
    this.exiting = false;
    this.phase = 'requesting';
    this.requestLock(++this.requestId, true);
  }

  private requestLock(id: number, raw: boolean) {
    const failed = (error: unknown) => {
      if (id !== this.requestId) return;
      this.pending = null;
      if (this.phase !== 'requesting') return;
      if (raw && error instanceof Error && error.name === 'NotSupportedError' && this.foreground() && !document.pointerLockElement) {
        this.requestLock(id, false);
      } else this.release(true);
    };

    try {
      const result = raw
        ? this.dom.requestPointerLock({ unadjustedMovement: true })
        : this.dom.requestPointerLock();
      if (result === undefined) {
        if (this.phase === 'requesting') this.pending = 'legacy';
        return;
      }
      if (this.phase === 'requesting') this.pending = 'promise';
      result.then(() => {
        // Permission may arrive after blur or even after listeners were removed.
        if (id !== this.requestId) return;
        this.pending = null;
        if (this.phase === 'released' || !this.foreground()) this.release(true);
      }, failed);
    } catch (error) {
      failed(error);
    }
  }

  unlock() { this.release(false); }

  down(code: string) { return this.keys.has(code); }
  pressed(code: string) { return this.justKeys.has(code); }
  btn(button: number) { return this.buttons.has(button); }
  btnPressed(button: number) { return this.justButtons.has(button); }

  consumeMouse() {
    const movement = { dx: this.dx, dy: this.dy };
    this.dx = 0;
    this.dy = 0;
    return movement;
  }

  consumeWheel() {
    const wheel = this.wheel;
    this.wheel = 0;
    return wheel;
  }

  reset() {
    this.keys.clear();
    this.justKeys.clear();
    this.buttons.clear();
    this.justButtons.clear();
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
  }

  destroy() {
    this.destroyed = true;
    this.onLockChange = null;
    this.unlock();
    window.removeEventListener('keydown', this.handlers.keydown);
    window.removeEventListener('keyup', this.handlers.keyup);
    window.removeEventListener('blur', this.handlers.blur);
    window.removeEventListener('focus', this.handlers.focus);
    window.removeEventListener('pagehide', this.handlers.blur);
    window.removeEventListener('pageshow', this.handlers.focus);
    document.removeEventListener('visibilitychange', this.handlers.visibilitychange);
    document.removeEventListener('mousemove', this.handlers.mousemove);
    document.removeEventListener('mousedown', this.handlers.mousedown);
    document.removeEventListener('mouseup', this.handlers.mouseup);
    document.removeEventListener('wheel', this.handlers.wheel);
    document.removeEventListener('contextmenu', this.handlers.contextmenu);
    // Older browsers only signal the pending result with a document event.
    if (this.pending !== 'legacy') this.finishLegacyRequest();
  }

  private finishLegacyRequest() {
    if (this.pending === 'legacy') this.pending = null;
    if (!this.destroyed) return;
    document.removeEventListener('pointerlockchange', this.handlers.pointerlockchange);
    document.removeEventListener('pointerlockerror', this.handlers.pointerlockerror);
  }

  // Call at the end of each rendered frame.
  endFrame() {
    this.justKeys.clear();
    this.justButtons.clear();
  }
}
