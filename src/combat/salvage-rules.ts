import { clamp } from '../core/utils.js';

export const SALVAGE_COLLECT_RADIUS = 10;
export const SALVAGE_LIFE_FLOOR = 5;
const SALVAGE_PULL_MIN = 150;
const SALVAGE_PULL_MAX = 360;
const SALVAGE_PULL_DISTANCE_FACTOR = 1.1;

export function preserveSalvageLife(life: number): number {
  return Math.max(life, SALVAGE_LIFE_FLOOR);
}

export function salvageRecallSpeed(distance: number, multiplier = 1): number {
  const safeMultiplier = Number.isFinite(multiplier) ? Math.max(0, multiplier) : 1;
  return clamp(
    distance * SALVAGE_PULL_DISTANCE_FACTOR,
    SALVAGE_PULL_MIN,
    SALVAGE_PULL_MAX,
  ) * safeMultiplier;
}
