import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

// The wingman builds a ship mesh; stub the builder so the logic runs headless.
vi.mock('./ships.js', async (importActual: any) => {
  const actual = await importActual() as any;
  return {
    ...actual,
    createWingmanShip: (mode: string) => {
      const g = new THREE.Group();
      g.userData = {
        mode,
        engines: [],
        mounts: [new THREE.Vector3(1, 0, -1), new THREE.Vector3(-1, 0, -1)],
        lineMat: new THREE.LineBasicMaterial(),
      };
      return g;
    },
  };
});

import type { RuntimeContext } from './types/runtime.js';
import { Wingman } from './wingman.js';

function makeCtx(): RuntimeContext {
  const fill = { style: {} };
  const root = {
    dataset: {},
    querySelector: vi.fn(() => ({ textContent: '' })),
    classList: { add: vi.fn(), remove: vi.fn() },
  };
  // 测试只用到 Wingman 实际访问的字段，其余用断言省略（headless mock）。
  return {
    scene: { add: vi.fn() },
    player: {
      pos: new THREE.Vector3(0, 0, 0),
      ship: { quaternion: new THREE.Quaternion(), position: new THREE.Vector3() },
      hp: 100,
      maxHp: 100,
      shield: 100,
      maxShield: 100,
      dead: false,
      applyPowerup: vi.fn(),
    },
    enemies: { list: [], powerups: [] },
    proj: { spawnBullet: vi.fn(() => true) as any },
    hud: { toast: vi.fn(), el: { wingmanFill: fill, wingman: root } },
    settings: { wingmanMode: 'assault' },
    fx: { ring: vi.fn(), flash: vi.fn() },
    audio: { tone: vi.fn(), pickup: vi.fn() },
    game: { onWingmanEvent: vi.fn() },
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
    expect((ctx.proj.spawnBullet as any).mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('switches incarnation without resetting HP or upgrades', () => {
    const ctx = makeCtx();
    const w = new Wingman(ctx);
    w.spawn();
    w.hp = 47;
    w.upStacks.damage = 3;
    w.setMode('repair', { announce: true });
    expect(w.mode).toBe('repair');
    expect(w.hp).toBe(47);
    expect(w.upStacks.damage).toBe(3);
    expect(w.models.repair!.visible).toBe(true);
    expect(w.models.assault!.visible).toBe(false);
    expect(ctx.game.onWingmanEvent).toHaveBeenCalledWith('mode-switch');
  });

  it('repair mode restores bounded shield and hull on cooldown', () => {
    const ctx = makeCtx();
    const w = new Wingman(ctx);
    w.spawn();
    w.setMode('repair');
    ctx.player.hp = 40;
    ctx.player.shield = 20;
    w.repairT = 0;
    w.update(0.1, 0);
    expect(ctx.player.hp).toBe(50);
    expect(ctx.player.shield).toBe(48);
    expect(w.repairT).toBeGreaterThan(30);
    expect(ctx.game.onWingmanEvent).toHaveBeenCalledWith('repair');
  });

  it('salvage mode magnetizes and collects a nearby powerup', () => {
    const ctx = makeCtx();
    const w = new Wingman(ctx);
    w.spawn();
    w.setMode('salvage');
    const group = new THREE.Group();
    const powerup = {
      type: 'S',
      group,
      pos: w.pos.clone(),
      active: true,
      life: 10,
      t: 0,
    };
    (ctx.enemies.powerups as any[]).push(powerup);
    w.update(0.1, 0);
    expect(powerup.active).toBe(false);
    expect(ctx.player.applyPowerup).toHaveBeenCalledWith('S');
    expect(ctx.game.onWingmanEvent).toHaveBeenCalledWith('salvage');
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
