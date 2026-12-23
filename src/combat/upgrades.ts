// Roguelite upgrade cards offered every couple of waves.

import type { Companion } from '../companions/companion.js';
import { t } from '../i18n.js';
import type { Player } from '../player/player.js';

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
  { id: 'dmg',     icon: '✸', name: t('crew.upgrade.dmg.name'), desc: t('crew.upgrade.dmg.desc'), max: 5, apply: (p) => { p.dmgMul *= 1.15; } },
  { id: 'rof',     icon: '≡', name: t('crew.upgrade.rof.name'), desc: t('crew.upgrade.rof.desc'), max: 4, apply: (p) => { p.fireRateMul *= 1.14; } },
  { id: 'shield',  icon: '◈', name: t('crew.upgrade.shield.name'), desc: t('crew.upgrade.shield.desc'), max: 3, apply: (p) => { p.maxShield += 30; p.shield = p.maxShield; } },
  { id: 'hull',    icon: '⬡', name: t('crew.upgrade.hull.name'), desc: t('crew.upgrade.hull.desc'), max: 3, apply: (p) => { p.maxHp += 25; p.hp = p.maxHp; } },
  { id: 'engine',  icon: '»', name: t('crew.upgrade.engine.name'), desc: t('crew.upgrade.engine.desc'), max: 3, apply: (p) => { p.speedMul *= 1.1; p.energyRegenMul *= 1.25; } },
  { id: 'm-volley', icon: '▲', name: t('crew.upgrade.m-volley.name'), desc: t('crew.upgrade.m-volley.desc'), max: 3, apply: (p) => { p.missileVolley += 1; } },
  { id: 'm-scatter', icon: '✧', name: t('crew.upgrade.m-scatter.name'), desc: t('crew.upgrade.m-scatter.desc'), max: 1, apply: (p) => { p.missileScatter += 1; } },
  { id: 'm-dmg',    icon: '✸', name: t('crew.upgrade.m-dmg.name'), desc: t('crew.upgrade.m-dmg.desc'), max: 3, apply: (p) => { p.missileDmgMul *= 1.2; } },
  { id: 'm-rof',    icon: '≡', name: t('crew.upgrade.m-rof.name'), desc: t('crew.upgrade.m-rof.desc'), max: 3, apply: (p) => { p.missileCdMul *= 0.85; } },
  { id: 'laser',   icon: '|', name: t('crew.upgrade.laser.name'), desc: t('crew.upgrade.laser.desc'), max: 2, apply: (p) => { p.laserCostMul *= 0.75; } },
  { id: 'dash',    icon: '⟫', name: t('crew.upgrade.dash.name'), desc: t('crew.upgrade.dash.desc'), max: 2, apply: (p) => { p.dashCdMax *= 0.75; } },
  { id: 'nova',    icon: '✹', name: t('crew.upgrade.nova.name'), desc: t('crew.upgrade.nova.desc'), max: 2, apply: (p) => { p.novaCdMax *= 0.7; } },
  { id: 'vamp',    icon: '✚', name: t('crew.upgrade.vamp.name'), desc: t('crew.upgrade.vamp.desc'), max: 2, apply: (p) => { p.killHeal += 4; } },
  { id: 'flare',   icon: '❋', name: t('crew.upgrade.flare.name'), desc: t('crew.upgrade.flare.desc'), max: 2, apply: (p) => { p.flareCdMax *= 0.7; } },
  { id: 'aim',     icon: '◎', name: t('crew.upgrade.aim.name'), desc: t('crew.upgrade.aim.desc'), max: 2, apply: (p) => { p.assistCos = 1 - (1 - p.assistCos) * 1.35; } },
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
// array so the player upgrades above and their unique-id contract are
// untouched. Each `apply(w)` mutates the companion instance instead of the player.
export const COMPANION_UPGRADES: CompanionUpgrade[] = [
  { id: 'w-dmg',  icon: '✸', name: t('crew.upgrade.w-dmg.name'), desc: t('crew.upgrade.w-dmg.desc'), max: 4, apply: (w) => { w.dmgMul *= 1.2; } },
  { id: 'w-hull', icon: '⬡', name: t('crew.upgrade.w-hull.name'), desc: t('crew.upgrade.w-hull.desc'), max: 3, apply: (w) => { w.maxHp += 40; if (w.alive) w.hp += 40; } },
  { id: 'w-resp', icon: '↻', name: t('crew.upgrade.w-resp.name'), desc: t('crew.upgrade.w-resp.desc'), max: 3, apply: (w) => { w.respawnMul *= 0.75; } },
  { id: 'w-rof',  icon: '≡', name: t('crew.upgrade.w-rof.name'), desc: t('crew.upgrade.w-rof.desc'), max: 3, apply: (w) => { w.fireRateMul *= 1.15; } },
  { id: 'w-repair', icon: '+', name: t('crew.upgrade.w-repair.name'), desc: t('crew.upgrade.w-repair.desc'), max: 3, apply: (w) => { w.repairMul *= 1.18; } },
  { id: 'w-salvage', icon: '⌁', name: t('crew.upgrade.w-salvage.name'), desc: t('crew.upgrade.w-salvage.desc'), max: 3, apply: (w) => { w.salvageMul *= 1.18; } },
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
