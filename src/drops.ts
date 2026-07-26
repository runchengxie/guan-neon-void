
import type { EnemyType } from './types/entities';

const DROP_CHANCES: Partial<Record<EnemyType, number>> = {
  scout: 0.13,
  kamikaze: 0.13,
  gunship: 0.3,
  heavy: 0.55,
  elite: 0.65,
};

export function choosePowerupType(roll: number): string {
  if (roll < 0.28) return 'H';
  if (roll < 0.5) return 'S';
  if (roll < 0.75) return 'M';
  return 'W';
}

export function enemyDropChance(type: EnemyType): number {
  return DROP_CHANCES[type] ?? 0;
}

export function chooseBossSustainDrop(roll: number): string {
  return roll < 0.5 ? 'H' : 'S';
}
