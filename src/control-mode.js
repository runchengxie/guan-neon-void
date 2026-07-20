// Control-mode selection: desktop (pointer lock + keyboard) vs touch overlay.
export const CONTROL_MODES = ['desktop', 'touch'];

export const CONTROL_MODE_KEY = 'neonvoid.controls';

// Prefer touch only when the device has no fine pointer; hybrid devices
// (touch laptops) keep desktop controls and can switch manually.
export function detectDefaultMode({ coarsePointer = false, finePointer = false, hasTouch = false } = {}) {
  if (finePointer) return 'desktop';
  if (coarsePointer || hasTouch) return 'touch';
  return 'desktop';
}

export function loadControlMode(storage, fallback = 'desktop') {
  try {
    const value = storage?.getItem(CONTROL_MODE_KEY);
    if (CONTROL_MODES.includes(value)) return value;
  } catch {
    // storage unavailable (private mode) - fall through to detection default
  }
  return fallback;
}

export function saveControlMode(storage, mode) {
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
export function steerDelta(axis, dt, rate = STEER_RATE) {
  return axis * Math.abs(axis) * rate * dt;
}
