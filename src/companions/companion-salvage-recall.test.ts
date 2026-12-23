import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../models/ships.js', async (importActual: any) => {
  const actual = await importActual() as any;
  return {
    ...actual,
    createCompanionShip: (mode: string) => {
      const group = new THREE.Group();
      group.userData = {
        mode,
        engines: [],
        mounts: [],
        lineMat: new THREE.LineBasicMaterial(),
      };
      return group;
    },
  };
});

import { choosePowerupType } from '../combat/drops.js';
import type { RuntimeContext } from '../types/runtime.js';
import { Companion } from './companion.js';

function makeCtx(): RuntimeContext {
  const fill = { style: {} };
  const root = {
    dataset: {},
    querySelector: vi.fn(() => ({ textContent: '' })),
    classList: { add: vi.fn(), remove: vi.fn() },
  };
  return {
    scene: { add: vi.fn() },
    player: {
      pos: new THREE.Vector3(),
      ship: { quaternion: new THREE.Quaternion() },
      hp: 100,
      maxHp: 100,
      shield: 100,
      maxShield: 100,
      lastHit: -10,
      dead: false,
      applyPowerup: vi.fn(),
      setShieldBoost: vi.fn(),
    },
    enemies: { list: [], powerups: [] },
    proj: { spawnBullet: vi.fn() },
    hud: { toast: vi.fn(), el: { companionFill: fill, companion: root } },
    settings: { companionMode: 'salvage' },
    fx: { ring: vi.fn(), flash: vi.fn(), sparks: vi.fn() },
    audio: { tone: vi.fn(), pickup: vi.fn() },
    game: { onCompanionEvent: vi.fn() },
  } as unknown as RuntimeContext;
}

describe('Companion full-field salvage recall', () => {
  it('pulls a distant expiring powerup toward the player and preserves it', () => {
    const ctx = makeCtx();
    const companion = new Companion(ctx);
    companion.spawn();
    const powerup = {
      type: 'W',
      group: new THREE.Group(),
      pos: new THREE.Vector3(500, 0, 0),
      active: true,
      life: 0.1,
      t: 0,
    };
    (ctx.enemies.powerups as any[]).push(powerup);

    companion.update(0.05, 1);

    expect(powerup.pos.x).toBeLessThan(500);
    expect(powerup.life).toBe(5);
    expect(ctx.player.applyPowerup).not.toHaveBeenCalled();
  });

  it('enables the 35% W weighting only while salvage is alive', () => {
    const ctx = makeCtx();
    const companion = new Companion(ctx);
    companion.spawn();
    expect(choosePowerupType(0.7)).toBe('W');

    companion.reset();
    expect(choosePowerupType(0.7)).toBe('M');
  });
});
