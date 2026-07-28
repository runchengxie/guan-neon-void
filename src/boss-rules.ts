
export const BOSS_PATTERN_CYCLES: string[][] = [
  ['spiral', 'rest', 'volley', 'rest'],
  ['shotgun', 'rest', 'missiles', 'rest'],
  ['pulse', 'rest', 'brood', 'rest'],
];

export function bossHpScale(kind: number, variant?: { hpScaleOverride?: number }): number {
  if (variant?.hpScaleOverride !== undefined) return variant.hpScaleOverride;
  if (kind === 2) return 1.25;
  if (kind === 1) return 0.85;
  return 1;
}

export function bossMovementProfile(
  kind: number,
  phase: number,
  variant?: { movementOverride?: { far: number; near: number; speed: number } },
): { far: number; near: number; speed: number } {
  if (variant?.movementOverride) return variant.movementOverride;
  return {
    far: kind === 1 ? 220 : kind === 2 ? 330 : 280,
    near: kind === 1 ? 140 : kind === 2 ? 240 : 190,
    speed: (kind === 1 ? 17 : kind === 2 ? 8 : 11) + phase * 3,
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
