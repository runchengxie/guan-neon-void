import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

// Ship/boss/powerup builders only need a 2D canvas for the additive glow
// sprite texture. Stub just those texture factories so geometry construction
// (the real logic) runs headless.
vi.mock('../core/utils.js', async (importActual: any) => {
  const actual = await importActual() as any;
  return { ...actual, makeGlowTexture: () => ({}), makeRingTexture: () => ({}) };
});

import {
  BOSS_KINDS,
  createBoss,
  createCompanionShip,
  createMissileMesh,
  createPlayerShip,
  createPowerup,
  createShip,
  getAssets,
  PLAYER_VARIANTS,
  POWERUP_DEFS,
  SHIP_COLORS,
  SKINS,
  setShipPreview,
} from './ships.js';

const ENEMY_TYPES = ['scout', 'kamikaze', 'gunship', 'heavy', 'elite', 'charger', 'turret', 'healer'];

it.each(PLAYER_VARIANTS)('shares $id preview shading without changing the flight material', variant => {
  const preview = createPlayerShip(variant.id, 0x9070ff);
  const flight = createPlayerShip(variant.id, 0x9070ff);
  const hull = preview.userData.hull;
  const other = flight.userData.hull;
  expect(hull.geometry).toBe(other.geometry);
  const original = hull.material.color.clone();
  setShipPreview(preview, true);
  const colors = hull.geometry.getAttribute('color');
  expect(colors.count).toBe(hull.geometry.getAttribute('position').count);
  expect(new Set(colors.array).size).toBeGreaterThan(10);
  expect(hull.material.vertexColors).toBe(true);
  expect(other.material.vertexColors).toBe(false);
  expect(other.material.color).toEqual(original);
  const version = hull.material.version;
  setShipPreview(preview, true);
  expect(hull.material.version).toBe(version);
  setShipPreview(preview, false);
  expect(hull.material.color).toEqual(original);
  expect(hull.material.vertexColors).toBe(false);
  preview.userData.dispose();
  flight.userData.dispose();
});

it.each(PLAYER_VARIANTS)('anchors $id exhaust geometry to every nozzle without pointing it at the camera', variant => {
  const model = createPlayerShip(variant.id, 0xff9911);
  const engines = model.userData.engines as THREE.Mesh[];
  const nozzles = variant.build().engines;
  expect(engines).toHaveLength(nozzles.length);
  engines.forEach((engine, i) => {
    expect(engine).toBeInstanceOf(THREE.Mesh);
    expect(engine.geometry).toBe(engines[0].geometry);
    expect(engine.position).toEqual(nozzles[i]);
    const bounds = new THREE.Box3().setFromObject(engine);
    expect(bounds.min.z).toBeCloseTo(nozzles[i].z);
    expect(bounds.max.z).toBeGreaterThan(bounds.min.z);
    expect(bounds.max.x - bounds.min.x).toBeLessThan(1);
  });
  model.userData.dispose();
});

it('keeps the hull finish off unpainted upgrade meshes and releases all player materials', () => {
  const ship = createPlayerShip('phantom', 0x00f6ff);
  const { hull, engines, lineMat, upgradeModules } = ship.userData;
  const plain = upgradeModules[0].children[0].material;
  expect(plain).not.toBe(hull.material);
  for (const module of upgradeModules) {
    expect(module.children[0].material).toBe(plain);
    expect(module.children[1].material).toBe(lineMat);
  }
  expect(engines.every((engine: THREE.Mesh) => engine.material === engines[0].material)).toBe(true);
  expect(ship.children).toHaveLength(2 + engines.length + upgradeModules.length);
  const materials = [hull.material, engines[0].material, plain, lineMat];
  const releases = materials.map(m => vi.spyOn(m, 'dispose'));
  setShipPreview(ship, true);
  expect(plain.vertexColors).toBe(false);
  ship.userData.dispose();
  for (const release of releases) expect(release).toHaveBeenCalledTimes(1);
});

describe('ship data tables', () => {
  it('SHIP_COLORS covers every ship type', () => {
    expect(Object.keys(SHIP_COLORS).sort()).toEqual([
      'boss', 'charger', 'elite', 'gunship', 'healer', 'heavy', 'kamikaze', 'player', 'scout', 'turret',
    ]);
  });

  it('SKINS is a non-empty list of id/name/hex entries', () => {
    expect(SKINS.length).toBeGreaterThan(0);
    for (const s of SKINS) {
      expect(typeof s.id).toBe('string');
      expect(typeof s.name).toBe('string');
      expect(typeof s.hex).toBe('number');
    }
  });

  it('PLAYER_VARIANTS each provide a build function', () => {
    expect(PLAYER_VARIANTS).toHaveLength(3);
    for (const v of PLAYER_VARIANTS) {
      expect(typeof v.id).toBe('string');
      expect(typeof v.build).toBe('function');
    }
  });

  it('BOSS_KINDS defines six bosses, each with variants', () => {
    expect(BOSS_KINDS).toHaveLength(6);
    for (const b of BOSS_KINDS) {
      expect(typeof b.name).toBe('string');
      expect(typeof b.color).toBe('number');
      expect(Array.isArray(b.variants) && b.variants.length > 0).toBe(true);
    }
    expect(BOSS_KINDS.map((boss) => boss.portrait.neutral)).toEqual([
      '/avatars/nova-neutral.webp',
      '/avatars/scorpion-neutral.webp',
      '/avatars/weaver-neutral.webp',
      '/avatars/rabbit-neutral.webp',
      '/avatars/parrot-neutral.webp',
      '/avatars/horse-neutral.webp',
    ]);
  });

  it('POWERUP_DEFS covers the four pickup kinds', () => {
    expect(Object.keys(POWERUP_DEFS).sort()).toEqual(['H', 'M', 'S', 'W']);
    for (const def of Object.values(POWERUP_DEFS)) {
      expect(typeof def.color).toBe('number');
      expect(typeof def.label).toBe('string');
    }
  });
});

describe('getAssets (enemy hull geometry)', () => {
  it('builds merged fill + edge geometry for each enemy type', () => {
    for (const type of ENEMY_TYPES) {
      const a = getAssets(type);
      expect(a.fill).toBeInstanceOf(THREE.BufferGeometry);
      expect(a.edge).toBeInstanceOf(THREE.BufferGeometry);
      expect(a.radius).toBeGreaterThan(0);
    }
  });

  it('caches the built assets per type', () => {
    expect(getAssets('scout')).toBe(getAssets('scout'));
    expect(getAssets('heavy')).toBe(getAssets('heavy'));
  });
});

describe('createShip', () => {
  it('returns a group tagged with the enemy type and radius', () => {
    for (const type of ENEMY_TYPES) {
      const g = createShip(type);
      expect(g).toBeInstanceOf(THREE.Group);
      expect(g.userData.type).toBe(type);
      expect(g.userData.radius).toBeGreaterThan(0);
    }
  });
});

describe('friendly ship silhouettes', () => {
  it('prebuilds four hidden player upgrade modules', () => {
    const ship = createPlayerShip('interceptor', 0x00f6ff);
    expect(ship.userData.upgradeModules).toHaveLength(4);
    expect(ship.userData.upgradeThresholds).toEqual([1, 3, 6, 10]);
    expect(ship.userData.upgradeModules.every((module: THREE.Group) => !module.visible)).toBe(true);
  });

  it('uses three dedicated AI-incarnation models', () => {
    const expected = {
      assault: '星羽',
      repair: '星语',
      salvage: '星雨',
    } as const;
    for (const [mode, persona] of Object.entries(expected)) {
      const ship = createCompanionShip(mode as keyof typeof expected);
      expect(ship.userData.type).toBe('companion');
      expect(ship.userData.autonomous).toBe(true);
      expect(ship.userData.mode).toBe(mode);
      expect(ship.userData.pilotPersona).toBe(persona);
      expect(ship.userData.engines).toHaveLength(3);
      expect(ship.userData.radius).toBeGreaterThan(0);
    }
  });
});

describe('createBoss', () => {
  const RADII = [17, 16, 18, 16, 17, 19];
  const CHASSIS = ['horseshoe-crab', 'wild-goose', 'jellyfish', 'tuna', 'sunfish', 'whale'];

  it('returns a boss group with the expected radius per kind', () => {
    for (let k = 0; k < RADII.length; k++) {
      const g = createBoss(k);
      expect(g.userData.type).toBe('boss');
      expect(g.userData.radius).toBe(RADII[k]);
      expect(g.userData.chassis).toBe(CHASSIS[k]);
    }
  });

  it('wraps the kind index', () => {
    expect(createBoss(6).userData.radius).toBe(RADII[0]);
  });

  it('keeps long fish and whale silhouettes visible while facing the player', () => {
    for (const kind of [3, 4, 5]) {
      const boss = createBoss(kind);
      expect(boss.userData.silhouette).toBeInstanceOf(THREE.Group);
      expect(Math.abs(boss.userData.silhouette.rotation.y)).toBeGreaterThan(0.1);
    }
  });
});

describe('createPowerup / createMissileMesh', () => {
  it('createPowerup returns a group with the pickup radius', () => {
    const g = createPowerup('W');
    expect(g.userData.type).toBe('W');
    expect(g.userData.radius).toBe(1.2);
  });

  it('createMissileMesh returns a group', () => {
    expect(createMissileMesh()).toBeInstanceOf(THREE.Group);
  });
});
