
import type { Vector3 } from 'three';

export function turnDirectionToward(current: Vector3, target: Vector3, maxRadians: number): Vector3 {
  const angle = current.angleTo(target);
  if (angle <= 1e-4) return current;
  const amount = Math.min(1, Math.max(0, maxRadians) / angle);
  return current.lerp(target, amount).normalize();
}
