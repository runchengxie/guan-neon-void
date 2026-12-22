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
  handlers: {
    keydown: (event: KeyboardEvent) => void;
    keyup: (event: KeyboardEvent) => void;
    blur: () => void;
    mousemove: (event: MouseEvent) => void;
    mousedown: (event: MouseEvent) => void;
    mouseup: (event: MouseEvent) => void;
    wheel: (event: WheelEvent) => void;
    contextmenu: (event: Event) => void;
    pointerlockchange: () => void;
  };

  constructor(dom: HTMLElement, captureKeys: () => boolean = () => true) {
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
        if (!captureKeys()) return;
        if (['Space', 'KeyE', 'KeyR', 'Tab'].includes(event.code)) event.preventDefault();
        if (!this.keys.has(event.code)) this.justKeys.add(event.code);
        this.keys.add(event.code);
      },
      keyup: (event) => this.keys.delete(event.code),
      blur: () => this.reset(),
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
      pointerlockchange: () => {
        if (!this.locked) this.reset();
        if (this.onLockChange) this.onLockChange(this.locked);
      },
    };

    window.addEventListener('keydown', this.handlers.keydown);
    window.addEventListener('keyup', this.handlers.keyup);
    window.addEventListener('blur', this.handlers.blur);
    document.addEventListener('mousemove', this.handlers.mousemove);
    document.addEventListener('mousedown', this.handlers.mousedown);
    document.addEventListener('mouseup', this.handlers.mouseup);
    document.addEventListener('wheel', this.handlers.wheel, { passive: true });
    document.addEventListener('contextmenu', this.handlers.contextmenu);
    document.addEventListener('pointerlockchange', this.handlers.pointerlockchange);
  }

  get locked(): boolean {
    return document.pointerLockElement === this.dom;
  }

  lock() {
    if (this.locked) return;

    const fallback = () => {
      try {
        const result = this.dom.requestPointerLock();
        result?.catch?.(() => {});
      } catch {
        // Pointer lock is unavailable in this browser or environment.
      }
    };

    try {
      const result = this.dom.requestPointerLock({ unadjustedMovement: true });
      result?.catch?.(fallback);
    } catch {
      fallback();
    }
  }

  unlock() {
    if (this.locked) document.exitPointerLock();
  }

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
    window.removeEventListener('keydown', this.handlers.keydown);
    window.removeEventListener('keyup', this.handlers.keyup);
    window.removeEventListener('blur', this.handlers.blur);
    document.removeEventListener('mousemove', this.handlers.mousemove);
    document.removeEventListener('mousedown', this.handlers.mousedown);
    document.removeEventListener('mouseup', this.handlers.mouseup);
    document.removeEventListener('wheel', this.handlers.wheel);
    document.removeEventListener('contextmenu', this.handlers.contextmenu);
    document.removeEventListener('pointerlockchange', this.handlers.pointerlockchange);
    this.reset();
    this.onLockChange = null;
  }

  // Call at the end of each rendered frame.
  endFrame() {
    this.justKeys.clear();
    this.justButtons.clear();
  }
}
