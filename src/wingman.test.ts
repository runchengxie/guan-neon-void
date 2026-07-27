import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// The wingman builds a ship mesh; stub the builder so the logic runs headless.
vi.mock('./ships.js', async (importActual: any) => {
  const actual = await importActual() as any;
  return {
    ...actual,
    createPlayerShip: () => {
      const g = new THREE.Group();
      g.userData = { engines: [], mounts: [] };
      return g;
    },
  };
});

import { Wingman } from './wingman.js';
import type { RuntimeContext } from './types/runtime.js';
import type { EnemyEntity } from './types/entities.js';

function makeCtx(): RuntimeContext {
  const fill = { style: {} };
  const root = { classList: { add: vi.fn(), remove: vi.fn() } };
  // 测试只用到 Wingman 实际访问的字段，其余用断言省略（headless mock）。
  return {
    scene: { add: vi.fn() },
    player: {
      pos: new THREE.Vector3(0, 0, 0),
      ship: { quaternion: new THREE.Quaternion(), position: new THREE.Vector3() },
    },
    enemies: { list: [] },
    proj: { spawnBullet: vi.fn(() => true) as any },
    hud: { toast: vi.fn(), el: { wingmanFill: fill, wingman: root } },
  } as unknown as RuntimeContext;
}

describe('Wingman', () => {
  it('spawn shows the HUD bar and positions near the player', () => {
    const ctx = makeCtx();
    const w = new Wingman(ctx);
    w.spawn();
    expect(w.alive).toBe(true);
    expect(w.hp).toBe(w.maxHp);
    expect(ctx.hud.el.wingman.classList.remove).toHaveBeenCalledWith('hidden');
    // ship placed at player.pos + FORM_OFFSET, so it is off the player
    expect(w.pos.length()).toBeGreaterThan(0);
  });

  it('fires ally (player-side, no-score) bullets at the nearest enemy', () => {
    const ctx = makeCtx();
    ctx.enemies.list = [
      { active: true, pos: new THREE.Vector3(0, 0, -50), vel: new THREE.Vector3(), isBoss: false } as any,
    ];
    const w = new Wingman(ctx);
    w.spawn();
    for (let i = 0; i < 20; i++) w.update(0.1, 0); // exceed the fire cooldown
    expect(ctx.proj.spawnBullet).toHaveBeenCalled();
    const call = (ctx.proj.spawnBullet as any).mock.calls[0][0]!;
    expect(call.isPlayer).toBe(true); // hits enemies, never the player
    expect(call.ally).toBe(true);     // exempt from score + player hitmarker
    expect(call.dmg).toBeGreaterThan(0);
    // distinct AI weapon: a thin/long teal beam bolt, not the player's pulse
    expect(call.kind).toBe('beam');
  });

  it('hides itself when shot down and respawns after the timer', () => {
    const ctx = makeCtx();
    const w = new Wingman(ctx);
    w.spawn();
    w.hp = 0;
    w.update(0.1, 0);
    expect(w.alive).toBe(false);
    expect(w.respawnT).toBeGreaterThan(0);
    expect(ctx.hud.el.wingman.classList.add).toHaveBeenCalledWith('hidden');
    for (let i = 0; i < 200; i++) w.update(0.1, 0); // > respawn window
    expect(w.alive).toBe(true);
  });
});
