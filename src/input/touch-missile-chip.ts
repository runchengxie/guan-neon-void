import type { RuntimeContext } from '../types/runtime.js';

const HOLD_DELAY = 0.26;

export class TouchMissileChip {
  private ctx: RuntimeContext;
  private chip: HTMLElement | null;
  private pointerId: number | null;
  private holdT: number;
  private firing: boolean;

  constructor(ctx: RuntimeContext) {
    this.ctx = ctx;
    this.chip = null;
    this.pointerId = null;
    this.holdT = 0;
    this.firing = false;
  }

  bind(chip: HTMLElement): void {
    this.chip = chip;
    chip.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (this.pointerId !== null) return;
      this.pointerId = event.pointerId;
      this.holdT = 0;
      try {
        chip.setPointerCapture?.(event.pointerId);
      } catch {
        // Synthetic pointer events and older WebViews may not support capture.
      }
    });
    chip.addEventListener('pointerup', (event) => {
      if (event.pointerId !== this.pointerId) return;
      const fired = this.firing;
      this.reset();
      try {
        chip.releasePointerCapture?.(event.pointerId);
      } catch {
        // The pointer may already have been released by the browser.
      }
      if (!fired) this.ctx.player.setWeapon('missile');
    });
    chip.addEventListener('pointercancel', (event) => {
      if (event.pointerId !== this.pointerId) return;
      this.reset();
      try {
        chip.releasePointerCapture?.(event.pointerId);
      } catch {
        // The pointer may already have been released by the browser.
      }
    });
  }

  update(dt: number, playing: boolean): void {
    if (!playing) {
      if (this.pointerId !== null || this.firing) this.reset();
      return;
    }
    if (this.pointerId === null || this.firing) return;
    this.holdT += dt;
    if (this.holdT < HOLD_DELAY) return;
    this.firing = true;
    this.ctx.input.justButtons.add(2);
    this.ctx.input.buttons.add(2);
    this.chip?.classList.add('quick-fire');
  }

  reset(): void {
    this.pointerId = null;
    this.holdT = 0;
    if (this.firing) this.ctx.input.buttons.delete(2);
    this.firing = false;
    this.chip?.classList.remove('quick-fire');
  }
}
