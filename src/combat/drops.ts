import type { EnemyType } from '../types/entities';

const DROP_CHANCES: Partial<Record<EnemyType, number>> = {
  scout: 0.13,
  kamikaze: 0.13,
  gunship: 0.3,
  heavy: 0.55,
  elite: 0.65,
};

const NORMAL_POWERUP_THRESHOLDS = [0.28, 0.5, 0.75] as const;
// Preserve the overall drop chance while raising W from 25% to 35%.
// The remaining 65% is split into H 24%, S 19% and M 22%.
const SALVAGE_POWERUP_THRESHOLDS = [0.24, 0.43, 0.65] as const;
let salvageDropBiasActive = false;

export function setSalvageDropBias(active: boolean): void {
  salvageDropBiasActive = active;
}

export function choosePowerupType(roll: number): string {
  const [healthEnd, shieldEnd, missileEnd] = salvageDropBiasActive
    ? SALVAGE_POWERUP_THRESHOLDS
    : NORMAL_POWERUP_THRESHOLDS;
  if (roll < healthEnd) return 'H';
  if (roll < shieldEnd) return 'S';
  if (roll < missileEnd) return 'M';
  return 'W';
}

export function enemyDropChance(type: EnemyType): number {
  return DROP_CHANCES[type] ?? 0;
}

export function chooseBossSustainDrop(roll: number): string {
  return roll < 0.5 ? 'H' : 'S';
}
