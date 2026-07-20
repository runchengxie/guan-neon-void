
const ENEMY_COSTS = {
  scout: 2,
  kamikaze: 2,
  gunship: 5,
  heavy: 9,
};

export function getAimSpread(wave) {
  return Math.max(0.02, 0.115 - wave * 0.008);
}

export function getUnlockedEnemyTypes(wave) {
  const unlocked = ['scout'];
  if (wave >= 3) unlocked.push('kamikaze');
  if (wave >= 4) unlocked.push('gunship');
  if (wave >= 6) unlocked.push('heavy');
  return unlocked;
}

export function getAttackCaps(wave) {
  return {
    attackers: Math.min(2 + Math.floor(wave / 4), 5),
    divers: wave < 6 ? 1 : 2,
  };
}

export function createWavePlan(wave, random = Math.random) {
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
  const queue = [];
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
