// Control-mode selection: desktop (pointer lock + keyboard) vs touch overlay.
export type ControlMode = 'desktop' | 'touch';

export const CONTROL_MODES: string[] = ['desktop', 'touch'];

export const CONTROL_MODE_KEY = 'neonvoid.controls';

interface DetectOptions {
  coarsePointer?: boolean;
  finePointer?: boolean;
  hasTouch?: boolean;
}

// Prefer touch only when the device has no fine pointer; hybrid devices
// (touch laptops) keep desktop controls and can switch manually.
export function detectDefaultMode({ coarsePointer = false, finePointer = false, hasTouch = false }: DetectOptions = {}): ControlMode {
  if (finePointer) return 'desktop';
  if (coarsePointer || hasTouch) return 'touch';
  return 'desktop';
}

export function loadControlMode(storage: Storage | null | undefined, fallback: ControlMode = 'desktop'): ControlMode {
  try {
    const value = storage?.getItem(CONTROL_MODE_KEY);
    if (typeof value === 'string' && CONTROL_MODES.includes(value)) return value as ControlMode;
  } catch {
    // storage unavailable (private mode) - fall through to detection default
  }
  return fallback;
}

export function saveControlMode(storage: Storage | null | undefined, mode: ControlMode): void {
  if (!CONTROL_MODES.includes(mode)) return;
  try {
    storage?.setItem(CONTROL_MODE_KEY, mode);
  } catch {
    // storage unavailable - selection simply won't persist
  }
}

// Baseline steer rate; the touch sensitivity setting scales it 0.5x..2x.
export const STEER_RATE = 900;

// Joystick deflection (-1..1) to a mouse-equivalent pixel delta for this frame.
// Quadratic response keeps small deflections precise for fine aiming while
// full deflection turns fast. Scaled by dt so turn rate is frame-rate independent.
export function steerDelta(axis: number, dt: number, rate = STEER_RATE): number {
  return axis * Math.abs(axis) * rate * dt;
}
