
import type { EnemyType } from './types/entities';

const ENEMY_COSTS: Record<string, number> = {
  scout: 2,
  kamikaze: 2,
  gunship: 5,
  heavy: 9,
  charger: 3,
  turret: 6,
  healer: 7,
};

export interface WavePlanBoss {
  kind: 'boss';
  bossLevel: number;
  queue: EnemyType[];
  spawnDelay: number;
}

export interface WavePlanOpening {
  kind: 'opening';
  queue: EnemyType[];
  spawnDelay: number;
}

export interface WavePlanNormal {
  kind: 'normal';
  queue: EnemyType[];
  spawnDelay: number;
}

export type WavePlan = WavePlanBoss | WavePlanOpening | WavePlanNormal;

export function getAimSpread(wave: number): number {
  return Math.max(0.02, 0.115 - wave * 0.008);
}

export function getUnlockedEnemyTypes(wave: number): EnemyType[] {
  const unlocked: EnemyType[] = ['scout'];
  if (wave >= 3) unlocked.push('kamikaze');
  if (wave >= 4) unlocked.push('gunship');
  if (wave >= 5) unlocked.push('charger', 'turret');
  if (wave >= 6) unlocked.push('heavy');
  if (wave >= 8) unlocked.push('healer');
  return unlocked;
}

export function getAttackCaps(wave: number): { attackers: number; divers: number } {
  return {
    attackers: Math.min(2 + Math.floor(wave / 4), 5),
    divers: wave < 6 ? 1 : 2,
  };
}

export function createWavePlan(wave: number, random: () => number = Math.random): WavePlan {
  if (wave % 5 === 0) {
    return {
      kind: 'boss',
      bossLevel: Math.ceil(wave / 5),
      queue: ['scout', 'scout'],
      spawnDelay: 4,
    };
  }

  if (wave === 1) {
    return {
      kind: 'opening',
      queue: ['scout', 'scout', 'scout'],
      spawnDelay: 0.4,
    };
  }

  let budget = 4 + wave * 2.2;
  const queue: EnemyType[] = [];
  const unlocked = getUnlockedEnemyTypes(wave);
  let guard = 60;
  while (budget > 0 && guard > 0) {
    guard--;
    const index = Math.floor(random() * unlocked.length);
    const type = unlocked[index];
    const cost = ENEMY_COSTS[type];
    if (cost > budget + 1) continue;
    queue.push(type);
    budget -= cost;
  }

  if (wave > 10) {
    queue.push('elite');
    if (wave >= 17) queue.push('elite');
  }

  return { kind: 'normal', queue, spawnDelay: 0.4 };
}
