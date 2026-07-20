
const DROP_CHANCES = {
  scout: 0.13,
  kamikaze: 0.13,
  gunship: 0.3,
  heavy: 0.55,
  elite: 0.65,
};

export function choosePowerupType(roll) {
  if (roll < 0.28) return 'H';
  if (roll < 0.5) return 'S';
  if (roll < 0.75) return 'M';
  return 'W';
}

export function enemyDropChance(type) {
  return DROP_CHANCES[type] ?? 0;
}

export function chooseBossSustainDrop(roll) {
  return roll < 0.5 ? 'H' : 'S';
}
