
export const BOSS_PATTERN_CYCLES: string[][] = [
  ['spiral', 'rest', 'volley', 'rest'],   // horseshoe crab: shell-ring sweep
  ['shotgun', 'rest', 'missiles', 'rest'], // goose: wing fan + pursuing flock
  ['pulse', 'rest', 'brood', 'rest'],     // jellyfish: electric bell + hatchlings
  ['volley', 'rest', 'shotgun', 'rest'], // tuna: straight-line lance
  ['pulse', 'rest', 'spiral', 'rest'],   // sunfish: mirror pulse + reflection
  ['missiles', 'rest', 'brood', 'rest'], // whale: heavy salvo + escort pods
];

// 各 boss 基础数值（变体可覆盖）。index = boss kind。
const BOSS_STATS: Array<{ hpScale: number; far: number; near: number; speed: number }> = [
  { hpScale: 1,    far: 280, near: 190, speed: 10 },
  { hpScale: 0.85, far: 220, near: 140, speed: 17 },
  { hpScale: 1.25, far: 330, near: 240, speed: 8 },
  { hpScale: 1.1,  far: 275, near: 175, speed: 18 },
  { hpScale: 1.15, far: 290, near: 205, speed: 9 },
  { hpScale: 1.35, far: 350, near: 250, speed: 8 },
];

export function bossHpScale(kind: number, variant?: { hpScaleOverride?: number }): number {
  if (variant?.hpScaleOverride !== undefined) return variant.hpScaleOverride;
  return BOSS_STATS[kind % BOSS_STATS.length]?.hpScale ?? 1;
}

export function bossMovementProfile(
  kind: number,
  phase: number,
  variant?: { movementOverride?: { far: number; near: number; speed: number } },
): { far: number; near: number; speed: number } {
  if (variant?.movementOverride) return variant.movementOverride;
  const s = BOSS_STATS[kind % BOSS_STATS.length] ?? BOSS_STATS[0];
  return {
    far: s.far,
    near: s.near,
    speed: s.speed + phase * 3,
  };
}

export function advanceBossPattern(
  kind: number,
  currentIndex: number,
  phase: number,
  level: number,
  patternCycleIndex: number = kind,
): { index: number; pattern: string; duration: number; volleyCount: number; shotDelay: number } {
  const cycle = BOSS_PATTERN_CYCLES[patternCycleIndex % BOSS_PATTERN_CYCLES.length];
  const index = (currentIndex + 1) % cycle.length;
  const pattern = cycle[index];
  const setup = bossPatternSetup(pattern, phase, level);
  return { index, pattern, ...setup };
}

export function bossPatternSetup(pattern: string, phase: number, level: number): { duration: number; volleyCount: number; shotDelay: number } {
  if (pattern === 'spiral') {
    return { duration: 3.2 + phase * 0.4, volleyCount: 0, shotDelay: 0 };
  }
  if (pattern === 'volley') {
    return { duration: 2.6, volleyCount: 4 + phase * 2 + (level - 1), shotDelay: 0.4 };
  }
  if (pattern === 'shotgun') {
    return { duration: 3, volleyCount: 3 + phase, shotDelay: 0.35 };
  }
  if (pattern === 'missiles') {
    return { duration: 2.8, volleyCount: 1 + phase, shotDelay: 0.3 };
  }
  if (pattern === 'pulse') {
    return { duration: 3.2, volleyCount: phase >= 2 ? 3 : 2, shotDelay: 0.3 };
  }
  if (pattern === 'brood') {
    return { duration: 1, volleyCount: 0, shotDelay: 0 };
  }
  return {
    duration: Math.max(0.8, 2.2 - phase * 0.3 - (level - 1) * 0.25),
    volleyCount: 0,
    shotDelay: 0,
  };
}
