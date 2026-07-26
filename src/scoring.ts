
export function comboMultiplier(combo: number): number {
  const extraKills = Math.max(0, combo - 1);
  return 1 + 0.25 * Math.min(extraKills, 16);
}

export function scoreForKill(baseScore: number, combo: number): number {
  return Math.floor(baseScore * comboMultiplier(combo));
}
