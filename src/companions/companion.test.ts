import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

// The companion builds a ship mesh; stub the builder so the logic runs headless.
vi.mock('../models/ships.js', async (importActual: any) => {
  const actual = await importActual() as any;
  return {
    ...actual,
    createCompanionShip: (mode: string) => {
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

import type { RuntimeContext } from '../types/runtime.js';
import { Companion } from './companion.js';

function makeCtx(): RuntimeContext {
  const fill = { style: {} };
  const root = {
    dataset: {},
    querySelector: vi.fn(() => ({ textContent: '' })),
    classList: { add: vi.fn(), remove: vi.fn() },
  };
  // 测试只用到 Companion 实际访问的字段，其余用断言省略（headless mock）。
  return {
    scene: { add: vi.fn() },
    player: {
      pos: new THREE.Vector3(0, 0, 0),
      ship: { quaternion: new THREE.Quaternion(), position: new THREE.Vector3() },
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
    proj: { spawnBullet: vi.fn(() => true) as any },
    hud: { toast: vi.fn(), comm: vi.fn(), el: { companionFill: fill, companion: root } },
    settings: { companionMode: 'assault' },
    fx: { ring: vi.fn(), flash: vi.fn(), sparks: vi.fn() },
    audio: { tone: vi.fn(), pickup: vi.fn() },
    game: { onCompanionEvent: vi.fn() },
    story: { enabled: true, prologueActive: false },
  } as unknown as RuntimeContext;
}

it('keeps the tutorial voice on the final switch and resumes pilot announcements afterwards', () => {
  const ctx = makeCtx();
  const wing = new Companion(ctx);
  wing.spawn();
  ctx.story.prologueActive = true;
  vi.mocked(ctx.game.onCompanionEvent).mockImplementationOnce(() => {
    ctx.story.prologueActive = false;
  });
  wing.setMode('repair', { announce: true });
  expect(ctx.game.onCompanionEvent).toHaveBeenCalledWith('mode-switch');
  expect(ctx.hud.comm).not.toHaveBeenCalled();
  wing.setMode('salvage', { announce: true });
  expect(ctx.hud.comm).toHaveBeenCalledTimes(1);
});

describe('Companion', () => {
  it('spawn shows the HUD bar and positions near the player', () => {
    const ctx = makeCtx();
    const w = new Companion(ctx);
    w.spawn();
    expect(w.alive).toBe(true);
    expect(w.hp).toBe(w.maxHp);
    expect(ctx.hud.el.companion.classList.remove).toHaveBeenCalledWith('hidden');
    // ship placed at player.pos + FORM_OFFSET, so it is off the player
    expect(w.pos.length()).toBeGreaterThan(0);
  });

  it('fires ally (player-side, no-score) bullets at the nearest enemy', () => {
    const ctx = makeCtx();
    ctx.enemies.list = [
      { active: true, pos: new THREE.Vector3(0, 0, -50), vel: new THREE.Vector3(), isBoss: false } as any,
    ];
    const w = new Companion(ctx);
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

  it('does not fire at enemies during the interactive prologue tutorial', () => {
    const ctx = makeCtx();
    ctx.enemies.list = [
      { active: true, pos: new THREE.Vector3(0, 0, -50), vel: new THREE.Vector3(), isBoss: false } as any,
    ];
    ctx.story.prologueActive = true;
    const w = new Companion(ctx);
    w.spawn();
    for (let i = 0; i < 20; i++) w.update(0.1, 0); // exceed the fire cooldown
    expect(ctx.proj.spawnBullet).not.toHaveBeenCalled();
  });

  it('switches incarnation without resetting HP or upgrades', () => {
    const ctx = makeCtx();
    const w = new Companion(ctx);
    w.spawn();
    w.hp = 47;
    w.upStacks.damage = 3;
    w.setMode('repair', { announce: true });
    expect(w.mode).toBe('repair');
    expect(w.hp).toBe(47);
    expect(w.upStacks.damage).toBe(3);
    expect(w.models.assault!.visible).toBe(true);
    expect(w.models.repair!.visible).toBe(false);
    w.update(0.3, 0.3);
    expect(w.models.repair!.visible).toBe(true);
    expect(w.models.assault!.visible).toBe(false);
    w.update(0.5, 0.8);
    expect(w.models.repair!.scale.x).toBe(1);
    expect(ctx.game.onCompanionEvent).toHaveBeenCalledWith('mode-switch');
  });
});

describe('Companion support roles', () => {
  it('normalizes cached models when a run resets during reconstruction', () => {
    const ctx = makeCtx();
    const w = new Companion(ctx);
    w.spawn();
    w.setMode('repair');
    w.update(0.12, 0.12);
    w.reset();
    w.spawn();
    expect(w.model.visible).toBe(true);
    expect(w.model.scale.x).toBe(1);
    expect(w.transitionT).toBe(0);
  });

  it('repair mode restores bounded shield and hull on cooldown', () => {
    const ctx = makeCtx();
    const w = new Companion(ctx);
    w.spawn();
    w.setMode('repair');
    w.update(0.8, 0.8);
    ctx.player.hp = 40;
    ctx.player.shield = 20;
    ctx.player.lastHit = 0.8;
    w.repairT = 0;
    w.update(0.1, 0.9);
    // 最近受击（仍在交火）：基础修复照常生效（护盾+1/结构+0.3），再叠加 38s 脉冲
    expect(ctx.player.hp).toBe(50.3);
    expect(ctx.player.shield).toBe(49);
    expect(w.repairT).toBeGreaterThan(30);
    expect(ctx.game.onCompanionEvent).toHaveBeenCalledWith('repair');
  });

  it('repair mode adds out-of-combat bonus on top of base regen', () => {
    const ctx = makeCtx();
    const w = new Companion(ctx);
    w.spawn();
    w.setMode('repair');
    w.update(0.8, 0.8);
    ctx.player.shield = 50;
    ctx.player.lastHit = 0;
    w.repairT = 20;
    w.update(1, 4);
    // 脱离战斗：基础(10/s) + 加成(10/s) = 20/s，dt=1 → 护盾 50→70
    expect(ctx.player.shield).toBe(70);
    expect(w.repairAura.group.visible).toBe(true);
  });

  it('salvage mode magnetizes and collects a nearby powerup', () => {
    const ctx = makeCtx();
    const w = new Companion(ctx);
    w.spawn();
    w.setMode('salvage');
    w.update(0.8, 0.8);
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
    expect(ctx.game.onCompanionEvent).toHaveBeenCalledWith('salvage');
  });

  it('keeps repair and salvage support-only while assault owns all gunfire', () => {
    const ctx = makeCtx();
    ctx.enemies.list = [
      { active: true, pos: new THREE.Vector3(0, 0, -50), vel: new THREE.Vector3(), isBoss: false } as any,
    ];
    const w = new Companion(ctx);
    w.spawn();
    w.setMode('repair');
    w.update(0.8, 0.8);
    for (let i = 0; i < 12; i++) w.update(0.1, 1 + i * 0.1);
    expect(ctx.proj.spawnBullet).not.toHaveBeenCalled();

    w.setMode('salvage');
    w.update(0.8, 3);
    for (let i = 0; i < 12; i++) w.update(0.1, 4 + i * 0.1);
    expect(ctx.proj.spawnBullet).not.toHaveBeenCalled();

    w.setMode('assault');
    w.update(0.8, 6);
    w.update(0.2, 6.2);
    expect(ctx.proj.spawnBullet).toHaveBeenCalled();
  });

  it('hides itself when shot down and respawns after the timer', () => {
    const ctx = makeCtx();
    const w = new Companion(ctx);
    w.spawn();
    w.hp = 0;
    w.update(0.1, 0);
    expect(w.alive).toBe(false);
    expect(w.respawnT).toBeGreaterThan(0);
    expect(ctx.hud.el.companion.classList.add).toHaveBeenCalledWith('hidden');
    for (let i = 0; i < 200; i++) w.update(0.1, 0); // > respawn window
    expect(w.alive).toBe(true);
  });
});

describe('Companion repair shield boost', () => {
  it('repair mode boosts player maxShield while alive and reverts on switch', () => {
    const ctx = makeCtx();
    const w = new Companion(ctx);
    w.spawn();
    w.setMode('repair');
    // 35% 上限加成（基础 100 → 135），且护盾跟随上涨
    expect(ctx.player.setShieldBoost).toHaveBeenCalledWith(35);
    w.setMode('assault');
    expect(ctx.player.setShieldBoost).toHaveBeenLastCalledWith(0);
  });

  it('removes the shield boost when the repair companion is shot down', () => {
    const ctx = makeCtx();
    const w = new Companion(ctx);
    w.spawn();
    w.setMode('repair');
    expect(ctx.player.setShieldBoost).toHaveBeenLastCalledWith(35);
    w.update(1, 1); // let the mode transition complete so update reaches the death branch
    w.hp = -1; // repair self-heals 10/s, so drain below zero to force the death branch
    w.update(0.1, 1.1);
    expect(w.alive).toBe(false);
    expect(ctx.player.setShieldBoost).toHaveBeenLastCalledWith(0);
  });

  it('re-applies the shield boost on respawn while still in repair mode', () => {
    const ctx = makeCtx();
    const w = new Companion(ctx);
    w.spawn();
    w.setMode('repair');
    w.hp = 0;
    w.update(0.1, 0);
    for (let i = 0; i < 200; i++) w.update(0.1, 0); // > respawn window
    expect(w.alive).toBe(true);
    expect(ctx.player.setShieldBoost).toHaveBeenLastCalledWith(35);
  });
});
