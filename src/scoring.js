
export function comboMultiplier(combo) {
  const extraKills = Math.max(0, combo - 1);
  return 1 + 0.25 * Math.min(extraKills, 16);
}

export function scoreForKill(baseScore, combo) {
  return Math.floor(baseScore * comboMultiplier(combo));
}
