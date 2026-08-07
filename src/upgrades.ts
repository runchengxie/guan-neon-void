// Roguelite upgrade cards offered every couple of waves.

import type { Companion } from './companion.js';
import type { Player } from './player.js';

export interface Upgrade {
  id: string;
  icon: string;
  name: string;
  desc: string;
  max: number;
  apply: (p: Player) => void;
}

export interface CompanionUpgrade {
  id: string;
  icon: string;
  name: string;
  desc: string;
  max: number;
  apply: (w: Companion) => void;
}

export const UPGRADES: Upgrade[] = [
  { id: 'dmg',     icon: '✸', name: '超载弹头',   desc: '所有武器伤害 +15%',            max: 5, apply: (p) => { p.dmgMul *= 1.15; } },
  { id: 'rof',     icon: '≡', name: '速射机构',   desc: '脉冲炮射速 +14%',              max: 4, apply: (p) => { p.fireRateMul *= 1.14; } },
  { id: 'shield',  icon: '◈', name: '偏导护盾',   desc: '护盾上限 +30，立即充满',        max: 3, apply: (p) => { p.maxShield += 30; p.shield = p.maxShield; } },
  { id: 'hull',    icon: '⬡', name: '纳米装甲',   desc: '结构上限 +25，完全修复',        max: 3, apply: (p) => { p.maxHp += 25; p.hp = p.maxHp; } },
  { id: 'engine',  icon: '»', name: '矢量引擎',   desc: '飞行速度 +10%，能量回复 +25%',  max: 3, apply: (p) => { p.speedMul *= 1.1; p.energyRegenMul *= 1.25; } },
  { id: 'm-volley', icon: '▲', name: '双联导弹',   desc: '每轮齐射多发 1 枚导弹',        max: 3, apply: (p) => { p.missileVolley += 1; } },
  { id: 'm-scatter', icon: '✧', name: '散射群',    desc: '齐射改为锁定多个目标',          max: 2, apply: (p) => { p.missileScatter += 1; } },
  { id: 'm-dmg',    icon: '✸', name: '强化弹头',   desc: '导弹伤害 +20%',                 max: 3, apply: (p) => { p.missileDmgMul *= 1.2; } },
  { id: 'm-rof',    icon: '≡', name: '快速装填',   desc: '导弹冷却 -15%',                 max: 3, apply: (p) => { p.missileCdMul *= 0.85; } },
  { id: 'laser',   icon: '|', name: '聚焦透镜',   desc: '激光能耗 -25%',                max: 2, apply: (p) => { p.laserCostMul *= 0.75; } },
  { id: 'dash',    icon: '⟫', name: '相位推进器', desc: '闪避冲刺冷却 -25%',            max: 2, apply: (p) => { p.dashCdMax *= 0.75; } },
  { id: 'nova',    icon: '✹', name: '新星电容',   desc: '新星爆弹冷却 -30%',            max: 2, apply: (p) => { p.novaCdMax *= 0.7; } },
  { id: 'vamp',    icon: '✚', name: '汲能核心',   desc: '每次击坠恢复 4 点结构',         max: 2, apply: (p) => { p.killHeal += 4; } },
  { id: 'flare',   icon: '❋', name: '诱饵工厂',   desc: '热诱弹冷却 -30%',              max: 2, apply: (p) => { p.flareCdMax *= 0.7; } },
  { id: 'aim',     icon: '◎', name: '瞄准芯片',   desc: '辅助瞄准锥角 +35%',            max: 2, apply: (p) => { p.assistCos = 1 - (1 - p.assistCos) * 1.35; } },
];

export function rollUpgrades(player: Player, n = 3, random = Math.random): Upgrade[] {
  const pool = UPGRADES.filter((upgrade) => ((player.upStacks as Record<string, number>)[upgrade.id] || 0) < upgrade.max);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const count = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  return pool.slice(0, Math.min(count, pool.length));
}

export function applyUpgrade(player: Player, upgrade: Upgrade): boolean {
  const stacks = (player.upStacks as Record<string, number>)[upgrade.id] || 0;
  if (stacks >= upgrade.max) return false;
  (player.upStacks as Record<string, number>)[upgrade.id] = stacks + 1;
  upgrade.apply(player);
  return true;
}

// Separate upgrade track for the story-mode companion (僚机). Kept in its own
// array so the 12 player upgrades above and their unique-id contract are
// untouched. Each `apply(w)` mutates the companion instance instead of the player.
export const COMPANION_UPGRADES: CompanionUpgrade[] = [
  { id: 'w-dmg',  icon: '✸', name: '星羽增幅弹', desc: '强袭化身伤害 +20%',        max: 4, apply: (w) => { w.dmgMul *= 1.2; } },
  { id: 'w-hull', icon: '⬡', name: '僚机装甲',   desc: '僚机结构上限 +40，立即补满', max: 3, apply: (w) => { w.maxHp += 40; if (w.alive) w.hp += 40; } },
  { id: 'w-resp', icon: '↻', name: '快速重组',   desc: '僚机重组时间 -25%',        max: 3, apply: (w) => { w.respawnMul *= 0.75; } },
  { id: 'w-rof',  icon: '≡', name: '星羽速射',   desc: '强袭化身射速 +15%',        max: 3, apply: (w) => { w.fireRateMul *= 1.15; } },
  { id: 'w-repair', icon: '+', name: '月澜精修', desc: '修复量与护盾增益 +18%',     max: 3, apply: (w) => { w.repairMul *= 1.18; } },
  { id: 'w-salvage', icon: '⌁', name: '露可磁场', desc: '补给归航速度 +18%',         max: 3, apply: (w) => { w.salvageMul *= 1.18; } },
];

export function rollCompanionUpgrades(companion: Companion, n = 3, random = Math.random): CompanionUpgrade[] {
  const pool = COMPANION_UPGRADES.filter((upgrade) => ((companion.upStacks as Record<string, number>)[upgrade.id] || 0) < upgrade.max);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const count = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  return pool.slice(0, Math.min(count, pool.length));
}

export function applyCompanionUpgrade(companion: Companion, upgrade: CompanionUpgrade): boolean {
  const stacks = (companion.upStacks as Record<string, number>)[upgrade.id] || 0;
  if (stacks >= upgrade.max) return false;
  (companion.upStacks as Record<string, number>)[upgrade.id] = stacks + 1;
  upgrade.apply(companion);
  return true;
}
