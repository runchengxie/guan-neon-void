import { describe, expect, it } from 'vitest';
import { applyCompanionUpgrade, applyUpgrade, COMPANION_UPGRADES, rollCompanionUpgrades, rollUpgrades, UPGRADES } from './upgrades.js';

function makePlayer(): any {
  return {
    upStacks: {},
    dmgMul: 1,
    fireRateMul: 1,
    maxShield: 100,
    shield: 50,
    maxHp: 100,
    hp: 50,
    speedMul: 1,
    energyRegenMul: 1,
    missileVolley: 1,
    missileScatter: 0,
    missileDmgMul: 1,
    missileCdMul: 1,
    laserCostMul: 1,
    dashCdMax: 2.8,
    novaCdMax: 18,
    killHeal: 0,
    flareCdMax: 7,
    assistCos: 0.982,
  };
}

function upgrade(id: any): any {
  return UPGRADES.find((item: any) => item.id === id);
}

describe('UPGRADES', () => {
  it('uses unique ids and positive stack limits', () => {
    const ids = UPGRADES.map((item: any) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of UPGRADES) {
      expect(item.max).toBeGreaterThan(0);
      expect(Number.isInteger(item.max)).toBe(true);
    }
  });
});

describe('rollUpgrades', () => {
  it('returns unique available upgrades without mutating the definitions', () => {
    const player = makePlayer();
    const before = UPGRADES.map((item: any) => item.id);
    const picks = rollUpgrades(player, 3, () => 0.25);

    expect(picks).toHaveLength(3);
    expect(new Set(picks.map((item: any) => item.id)).size).toBe(3);
    expect(UPGRADES.map((item: any) => item.id)).toEqual(before);
  });

  it('excludes upgrades that reached their stack limit', () => {
    const player = makePlayer();
    player.upStacks.dmg = upgrade('dmg').max;
    player.upStacks.rof = upgrade('rof').max;

    const picks = rollUpgrades(player, UPGRADES.length, () => 0);
    expect(picks.map((item: any) => item.id)).not.toContain('dmg');
    expect(picks.map((item: any) => item.id)).not.toContain('rof');
  });

  it('does not spend a second upgrade on an already split volley', () => {
    const player = makePlayer();
    const scatter = upgrade('m-scatter');
    expect(applyUpgrade(player, scatter)).toBe(true);
    expect(rollUpgrades(player, UPGRADES.length, () => 0)).not.toContain(scatter);
    expect(applyUpgrade(player, scatter)).toBe(false);
    expect(player.missileScatter).toBe(1);
  });

  it('handles empty and invalid counts', () => {
    const player = makePlayer();
    expect(rollUpgrades(player, 0, () => 0)).toEqual([]);
    expect(rollUpgrades(player, -3, () => 0)).toEqual([]);
    expect(rollUpgrades(player, Number.NaN, () => 0)).toEqual([]);
  });
});

describe('applyUpgrade', () => {
  it('applies every upgrade effect', () => {
    const cases: [any, (player: any) => void][] = [
      ['dmg', (player) => expect(player.dmgMul).toBeCloseTo(1.15)],
      ['rof', (player) => expect(player.fireRateMul).toBeCloseTo(1.14)],
      ['shield', (player) => {
        expect(player.maxShield).toBe(130);
        expect(player.shield).toBe(130);
      }],
      ['hull', (player) => {
        expect(player.maxHp).toBe(125);
        expect(player.hp).toBe(125);
      }],
      ['engine', (player) => {
        expect(player.speedMul).toBeCloseTo(1.1);
        expect(player.energyRegenMul).toBeCloseTo(1.25);
      }],
      ['m-volley', (player) => expect(player.missileVolley).toBe(2)],
      ['m-scatter', (player) => expect(player.missileScatter).toBe(1)],
      ['m-dmg', (player) => expect(player.missileDmgMul).toBeCloseTo(1.2)],
      ['m-rof', (player) => expect(player.missileCdMul).toBeCloseTo(0.85)],
      ['laser', (player) => expect(player.laserCostMul).toBeCloseTo(0.75)],
      ['dash', (player) => expect(player.dashCdMax).toBeCloseTo(2.1)],
      ['nova', (player) => expect(player.novaCdMax).toBeCloseTo(12.6)],
      ['vamp', (player) => expect(player.killHeal).toBe(4)],
      ['flare', (player) => expect(player.flareCdMax).toBeCloseTo(4.9)],
      ['aim', (player) => expect(player.assistCos).toBeCloseTo(0.9757)],
    ];

    for (const [id, assertEffect] of cases) {
      const player = makePlayer();
      const item = upgrade(id);
      expect(applyUpgrade(player, item)).toBe(true);
      expect(player.upStacks[id]).toBe(1);
      assertEffect(player);
    }
  });

  it('does not apply an upgrade beyond its stack limit', () => {
    const player = makePlayer();
    const item = upgrade('shield');
    player.upStacks.shield = item.max;

    expect(applyUpgrade(player, item)).toBe(false);
    expect(player.maxShield).toBe(100);
    expect(player.shield).toBe(50);
    expect(player.upStacks.shield).toBe(item.max);
  });
});

describe('COMPANION_UPGRADES', () => {
  function makeCompanion(): any {
    return {
      upStacks: {},
      dmgMul: 1,
      maxHp: 80,
      respawnMul: 1,
      fireRateMul: 1,
      repairMul: 1,
      salvageMul: 1,
      alive: false,
      hp: 0,
    };
  }

  it('uses unique ids and positive stack limits, separate from the player track', () => {
    const ids = COMPANION_UPGRADES.map((u: any) => u.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.some((id: any) => UPGRADES.some((u: any) => u.id === id))).toBe(false);
    for (const u of COMPANION_UPGRADES) expect(u.max).toBeGreaterThan(0);
  });

  it('applies the w-dmg effect to the companion instance', () => {
    const w = makeCompanion();
    const dmg = COMPANION_UPGRADES.find((u: any) => u.id === 'w-dmg') as any;
    applyCompanionUpgrade(w, dmg);
    expect(w.dmgMul).toBeCloseTo(1.2);
    expect(w.upStacks['w-dmg']).toBe(1);
  });

  it('provides dedicated repair and salvage upgrades', () => {
    const w = makeCompanion();
    applyCompanionUpgrade(w, COMPANION_UPGRADES.find((u: any) => u.id === 'w-repair') as any);
    applyCompanionUpgrade(w, COMPANION_UPGRADES.find((u: any) => u.id === 'w-salvage') as any);
    expect(w.repairMul).toBeCloseTo(1.18);
    expect(w.salvageMul).toBeCloseTo(1.18);
  });

  it('rolls available companion upgrades and respects the stack limit', () => {
    const w = makeCompanion();
    const picks = rollCompanionUpgrades(w, 4, () => 0.1);
    expect(picks.length).toBeGreaterThan(0);
    const item = picks[0];
    applyCompanionUpgrade(w, item);
    expect(w.upStacks[item.id]).toBe(1);
    // maxed out -> further apply refused
    w.upStacks[item.id] = item.max;
    expect(applyCompanionUpgrade(w, item)).toBe(false);
  });
});
