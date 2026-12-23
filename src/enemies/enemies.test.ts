import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const RADIUS_BY_KIND = [17, 16, 18, 16, 17, 19];

// EnemyManager builds a pool of ship/boss/powerup meshes that need a 2D canvas
// (glow textures). Stub just the builders so the spawn/damage/boss logic runs
// headless; geometry content is not under test here.
vi.mock('../models/ships.js', async (importActual: any) => {
  const actual = await importActual();
  const fakeGroup = (radius: any, type: any = 'enemy') => {
    const g = new THREE.Group();
    g.userData = { type, radius, engines: [], mounts: [], lineMat: {}, dispose() {} };
    return g;
  };
  return {
    ...actual,
    createShip: (type: any) => fakeGroup(2, type),
    createBoss: (kind: any) => fakeGroup(RADIUS_BY_KIND[kind], 'boss'),
    createPowerup: (type: any) => fakeGroup(1.2, type),
    getAssets: () => ({
      fill: new THREE.BufferGeometry(),
      edge: new THREE.BufferGeometry(),
      radius: 2,
      mats: { line: new THREE.LineBasicMaterial() },
    }),
  };
});

import { EnemyManager } from './enemies';

function makeCtx() {
  const fn = () => vi.fn();
  return {
    scene: { add: fn() },
    player: {
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      dead: false,
      takeDamage: fn(),
      addStrikeCharge: fn(),
    },
    hud: {
      setWave: fn(), banner: fn(), showBoss: fn(), hideBoss: fn(), bossHp: fn(),
      damageFrom: fn(), damageFlash: fn(), hit: fn(), toast: fn(), skillFlash: fn(),
    },
    audio: {
      bossAlarm: fn(), setIntensity: fn(), tone: fn(), explosion: fn(),
      enemyShoot: fn(), kamikazeWarn: fn(), waveClear: fn(), pickup: fn(), missile: fn(),
    },
    fx: {
      flash: fn(), ring: fn(), explode: fn(), sparks: fn(), shake: fn(),
      trail: fn(), nova: fn(), emit: fn(), shakeEuler: new THREE.Euler(),
    },
    game: { addScore: fn(), registerKill: fn(), gameOver: fn(), pendingUpgrade: false },
    proj: { spawnBullet: fn(), spawnMissile: fn(), laserFrame: fn(), novaBlast: fn() },
    metrics: { recordPoolMiss: fn(), recordSeparationChecks: fn() },
  } as any;
}

// deterministic RNG: high roll => no random powerup drops
const FIXED_RANDOM = () => 0.99;

describe('EnemyManager spawn pools', () => {
  let em: any;
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockImplementation(FIXED_RANDOM);
    em = new EnemyManager(makeCtx());
  });
  afterEach(() => vi.restoreAllMocks());

  it('pre-allocates the configured pool sizes per enemy type', () => {
    expect(em.pools.scout).toHaveLength(18);
    expect(em.pools.kamikaze).toHaveLength(14);
    expect(em.pools.gunship).toHaveLength(10);
    expect(em.pools.heavy).toHaveLength(6);
    expect(em.pools.elite).toHaveLength(4);
    expect(em.pools.charger).toHaveLength(10);
    expect(em.pools.turret).toHaveLength(6);
    expect(em.pools.healer).toHaveLength(5);
  });

  it('builds one boss group per kind and a ring of powerups', () => {
    expect(em.bossGroups).toHaveLength(6);
    expect(em.powerups).toHaveLength(20); // 4 types x 5
  });
});

describe('EnemyManager.spawnEnemy', () => {
  let em: any;
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockImplementation(FIXED_RANDOM);
    em = new EnemyManager(makeCtx());
  });
  afterEach(() => vi.restoreAllMocks());

  it('activates a pooled enemy and scales its hp by wave', () => {
    em.wave = 0;
    const e = em.spawnEnemy('scout');
    expect(e.active).toBe(true);
    expect(e.hp).toBe(18); // base hp, no wave scaling at wave 0
    expect(em.aliveCount()).toBe(1);

    em.wave = 10;
    const e2 = em.spawnEnemy('scout');
    expect(e2.hp).toBeCloseTo(18 * 1.3); // 1 + 10*0.03
  });

  it('returns null and reports a pool miss when the pool is exhausted', () => {
    em.wave = 0;
    for (let i = 0; i < 18; i++) em.spawnEnemy('scout');
    const ctx = em.ctx;
    expect(em.spawnEnemy('scout')).toBeNull();
    expect(ctx.metrics.recordPoolMiss).toHaveBeenCalledWith('enemy:scout');
  });
});

describe('EnemyManager.damage / kill', () => {
  let em: any;
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockImplementation(FIXED_RANDOM);
    em = new EnemyManager(makeCtx());
    em.wave = 0;
  });
  afterEach(() => vi.restoreAllMocks());

  it('deactivates and scores a killed enemy', () => {
    const e = em.spawnEnemy('scout');
    em.damage(e, 1000, e.pos, true);
    expect(e.active).toBe(false);
    expect(em.ctx.game.registerKill).toHaveBeenCalledWith(100, e.pos);
  });

  it('does not kill a boss directly - it enters the dying state', () => {
    em.spawnBoss(1);
    const b = em.boss;
    em.damage(b, 100000, b.pos, true);
    expect(b.active).toBe(true);
    expect(b.dying).toBe(true);
    expect(em.ctx.game.registerKill).not.toHaveBeenCalled();
  });
});

describe('EnemyManager.spawnBoss', () => {
  let em: any;
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockImplementation(FIXED_RANDOM);
    em = new EnemyManager(makeCtx());
  });
  afterEach(() => vi.restoreAllMocks());

  it('computes maxHp from level, kind hp scale and variant override', () => {
    em.spawnBoss(1); // kind 0, level 1, variant 0 (no override) -> 1x
    expect(em.boss.kind).toBe(0);
    expect(em.boss.variantIndex).toBe(0);
    expect(em.boss.maxHp).toBe(850);

    em.spawnBoss(2); // kind 1, level 2, variant 1 (疾袭, hpScaleOverride 0.75)
    expect(em.boss.kind).toBe(1);
    expect(em.boss.variantIndex).toBe(1);
    expect(em.boss.maxHp).toBeCloseTo(850 * 1.5 * 0.75);

    em.spawnBoss(3); // kind 2, level 3, variant 2 (静渊, no override) -> 1.25
    expect(em.boss.kind).toBe(2);
    expect(em.boss.variantIndex).toBe(2);
    expect(em.boss.maxHp).toBeCloseTo(850 * 2 * 1.25);
  });

  it('selects the boss group matching its kind', () => {
    em.spawnBoss(2);
    expect(em.boss.group).toBe(em.bossGroups[1]);
    expect(em.boss.radius).toBe(RADIUS_BY_KIND[1]);
  });
});

describe('EnemyManager boss phase thresholds', () => {
  let em: any;
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockImplementation(FIXED_RANDOM);
    em = new EnemyManager(makeCtx());
    em.spawnBoss(1); // maxHp 850, phase 1
  });
  afterEach(() => vi.restoreAllMocks());

  it('scores carrier kills without recharging, including delayed boss death and pooled reuse', () => {
    const { game, player } = em.ctx;
    game.onBossDefeated = vi.fn();
    const scout = em.spawnEnemy('scout');
    em.damage(scout, scout.hp, scout.pos, 'carrier');
    expect(game.registerKill).toHaveBeenCalledWith(scout.score, scout.pos);
    em.damage(em.boss, em.boss.hp, em.boss.pos, 'carrier');
    em.damage(em.boss, 1, em.boss.pos, true);
    em.updateBossDeathThroes(em.boss, 1.7);
    expect(game.registerKill).toHaveBeenCalledTimes(2);
    expect(game.onBossDefeated).toHaveBeenCalledWith(0);
    expect(game.pendingUpgrade).toBe(true);
    expect(player.addStrikeCharge).not.toHaveBeenCalled();
    em.spawnBoss(2);
    em.damage(em.boss, em.boss.hp, em.boss.pos, true);
    em.updateBossDeathThroes(em.boss, 1.7);
    expect(player.addStrikeCharge).toHaveBeenCalledWith(40);
    const next = em.spawnEnemy('scout');
    em.damage(next, next.hp, next.pos, true);
    expect(player.addStrikeCharge).toHaveBeenLastCalledWith(6);
  });

  it('steps phase 1 -> 2 -> 3 as hp ratio falls, then enters dying', () => {
    em.damage(em.boss, 300); // hp 550 (0.647) -> phase 2
    expect(em.boss.phase).toBe(2);

    em.damage(em.boss, 300); // hp 250 (0.294) -> phase 3
    expect(em.boss.phase).toBe(3);

    em.damage(em.boss, 300); // hp <= 0 -> dying
    expect(em.boss.dying).toBe(true);
  });
});

describe('EnemyManager.assignTokens', () => {
  let em: any;
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockImplementation(FIXED_RANDOM);
    em = new EnemyManager(makeCtx());
    em.wave = 0;
    for (let i = 0; i < 5; i++) em.spawnEnemy('scout');
  });
  afterEach(() => vi.restoreAllMocks());

  it('limits attackers to the wave attack cap (2 at wave 0)', () => {
    em.assignTokens();
    const attackers = em.list.filter((e: any) => e.canAttack).length;
    expect(attackers).toBe(2);
    const others = em.list.filter((e: any) => !e.canAttack && !e.canDive).length;
    expect(others).toBe(3);
  });

  it('skips tutorial enemies so they never receive attack tokens', () => {
    em.list[0].tutorial = true;
    em.list[1].tutorial = true;
    em.assignTokens();
    const attackers = em.list.filter((e: any) => e.canAttack).length;
    expect(attackers).toBe(2);
    const tutorialAttackers = em.list.filter((e: any) => e.tutorial && e.canAttack).length;
    expect(tutorialAttackers).toBe(0);
  });
});

describe('EnemyManager.updateEnemyContact', () => {
  let em: any;
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockImplementation(FIXED_RANDOM);
    em = new EnemyManager(makeCtx());
  });
  afterEach(() => vi.restoreAllMocks());

  it('does not damage the player or the enemy for tutorial enemies', () => {
    const e = em.spawnEnemy('scout');
    e.tutorial = true;
    e.def.contactDmg = 8;
    e.pos.copy(em.ctx.player.pos); // overlapping the player
    const hpBefore = e.hp;
    em.updateEnemyContact(e, 1 / 60);
    expect(e.hp).toBe(hpBefore); // no collision self-damage
    expect(em.ctx.player.takeDamage).not.toHaveBeenCalled();
  });
});

describe('EnemyManager.startWaves chapter start', () => {
  let em: any;
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockImplementation(FIXED_RANDOM);
    em = new EnemyManager(makeCtx());
  });
  afterEach(() => vi.restoreAllMocks());

  it('starts at wave 1 by default and advances correctly', () => {
    em.startWaves();
    expect(em.wave).toBe(0);
    em.beginWave();
    expect(em.wave).toBe(1);
  });

  it('honors a chapter start wave so jumping in starts mid-campaign', () => {
    em.startWaves(11);
    expect(em.wave).toBe(10);
    em.beginWave();
    expect(em.wave).toBe(11);
  });

  it('exposes the wave bonus only during a cleared intermission', () => {
    em.startWaves(1);
    expect(em.waveBonus).toBe(0);
    em.beginWave();
    em.waveComplete();
    expect(em.waveBonus).toBe(300);
    expect(em.ctx.game.addScore).toHaveBeenCalledWith(300);
    em.beginWave();
    expect(em.waveBonus).toBe(0);
    em.waveComplete();
    em.startWaves(6);
    expect(em.waveBonus).toBe(0);
  });

  it('clamps a non-positive start wave to 1', () => {
    em.startWaves(0);
    expect(em.wave).toBe(0);
  });
});
