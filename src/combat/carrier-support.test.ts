import { Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Player } from '../player/player.js';
import type { RuntimeContext } from '../types/runtime.js';

vi.mock('../models/ships.js', async (actual) => ({
  ...await actual<typeof import('../models/ships.js')>(),
  createPlayerShip: () => Object.assign(new Group(), { userData: { engines: [], mounts: [] } }),
}));

function enemy(x = 0, z = -350) {
  return { active: true, hp: 250, pos: new Vector3(x, 0, z), spawnT: 0, isBoss: false };
}

function setup(...list: ReturnType<typeof enemy>[]) {
  const damage = vi.fn();
  const spawnMissile = vi.fn(() => true);
  const novaBlast = vi.fn();
  const nearestHostileMissile = vi.fn();
  const assaultStrike = vi.fn();
  const ctx = {
    input: { pressed: (key: string) => key === 'KeyQ' },
    scene: new Scene(), camera: new PerspectiveCamera(70, 1, 0.1, 4000),
    story: { enabled: true, prologueActive: false },
    game: { state: 'playing', practice: false },
    enemies: { list, state: 'active', wave: 1, damage },
    env: { supportOrigin: new Vector3(0, 900, -1900) },
    fx: { supportFire: vi.fn(), nova: vi.fn(), ring: vi.fn() },
    audio: { nova: vi.fn() },
    hud: { skillFlash: vi.fn(), toast: vi.fn() },
    companion: { alive: true, pos: new Vector3(), mode: 'assault', assaultStrike },
    proj: { spawnMissile, novaBlast, nearestHostileMissile },
  } as unknown as RuntimeContext;
  const player = new Player(ctx);
  ctx.player = player;
  player.strikeCharge = 100;
  const support = player.support;
  support.update(0.01);
  return { ctx, player, support, damage, spawnMissile, novaBlast, nearestHostileMissile, assaultStrike };
}

describe('Story rescue and escort', () => {
  it('dispatches one emergency repair per flight', () => {
    const { support, player } = setup(enemy());
    player.hp = 10;
    support.update(0.5);
    expect(support.rescuing).toBe(true);
    support.update(2);
    expect(player.hp).toBe(22);
    support.update(4);
    expect(player.hp).toBe(22);
    expect(support.rescuing).toBe(false);
  });

  it('resets the attack timer on an escort kill and grants shields on success', () => {
    const first = enemy();
    const { ctx, player, support } = setup(first, enemy(10));
    ctx.enemies.wave = 11;
    support.update(9);
    first.active = false;
    support.update(2);
    expect(support.integrity).toBe(3);
    expect(support.countdown).toBe(8);
    player.shield = 0;
    support.finishEscort();
    expect(player.shield).toBe(15);
  });

  it('loses automatic fire for the remaining escort wave after three hits', () => {
    const { ctx, player, support, damage } = setup(enemy());
    ctx.enemies.wave = 11;
    for (let i = 0; i < 3; i++) support.update(10);
    expect(support.integrity).toBe(0);
    damage.mockClear();
    support.update(3);
    expect(damage).not.toHaveBeenCalled();
    player.shield = 0;
    support.finishEscort();
    expect(player.shield).toBe(0);
    ctx.enemies.wave = 12;
    support.update(3);
    expect(damage).toHaveBeenCalled();
  });

});

describe('Story carrier orders', () => {
  it('keeps the gauge when the displayed target disappears instead of switching targets', () => {
    const a = enemy();
    const { player, support, novaBlast } = setup(a, enemy(100), enemy(0, 40));
    expect(support.target).toBe(a);
    a.active = false;
    player.updateSkills(0.02);
    expect(novaBlast).not.toHaveBeenCalled();
    expect(player.strikeCharge).toBe(100);
    support.update(0.02);
    expect(support.mode).toBe('laser');
  });

  it('keeps close defense and wing fire while a beam follows its target', () => {
    const a = enemy();
    a.isBoss = true;
    const { support, player, damage, novaBlast, assaultStrike } = setup(a, enemy(10));
    expect(support.mode).toBe('laser');
    player.updateSkills(0.02);
    expect(novaBlast).toHaveBeenCalledOnce();
    expect(assaultStrike).toHaveBeenCalledOnce();
    expect(player.strikeCharge).toBe(0);
    for (let i = 0; i < 5; i++) support.update(0.16);
    expect(damage).toHaveBeenCalledTimes(5);
    expect(damage).toHaveBeenCalledWith(a, 32, a.pos, 'carrier');
    expect(support.calls).toBe(1);
  });

  it('hits a clustered group without a wingmate and avoids distant targets', () => {
    const { ctx, player, support, damage } = setup(enemy(), enemy(50), enemy(110));
    ctx.companion = null;
    expect(support.mode).toBe('barrage');
    player.updateSkills(0.02);
    expect(damage).toHaveBeenCalledTimes(2);
    expect(player.strikeCharge).toBe(0);
  });

  it('launches from orbit at scattered visible contacts and preserves charge when the pool is full', () => {
    const { ctx, player, support, spawnMissile } = setup(enemy(), enemy(100), enemy(0, 45));
    expect(support.mode).toBe('missile');
    spawnMissile.mockReturnValueOnce(false);
    player.updateSkills(0.02);
    expect(player.strikeCharge).toBe(100);
    spawnMissile.mockClear();
    player.updateSkills(0.02);
    expect(spawnMissile).toHaveBeenCalledTimes(2);
    expect(spawnMissile).toHaveBeenCalledWith(expect.objectContaining({ pos: ctx.env.supportOrigin, carrier: true }));
  });

  it('intercepts one missile then suppresses a fighter without landing a killing blow', () => {
    const a = enemy();
    a.hp = 3;
    const { support, damage, nearestHostileMissile } = setup(a);
    const incoming = { active: true, pos: new Vector3(), mesh: { visible: true } };
    nearestHostileMissile.mockReturnValue(incoming);
    support.update(2.5);
    expect(incoming.active).toBe(false);
    expect(incoming.mesh.visible).toBe(false);
    expect(support.cooldown).toBe(7);
    expect(damage).not.toHaveBeenCalled();
    support.update(0.02);
    expect(damage).toHaveBeenCalledWith(a, 2, a.pos, 'carrier');
    a.hp = 1;
    support.update(3);
    expect(damage).toHaveBeenCalledOnce();
    const second = { active: true, pos: new Vector3(), mesh: { visible: true } };
    nearestHostileMissile.mockReturnValue(second);
    support.update(3.9);
    expect(second.active).toBe(true);
    support.update(0.1);
    expect(second.active).toBe(false);
    support.reset();
    expect(support.cooldown).toBe(0);
    expect(support.target).toBeNull();
  });

  it('disables support outside active Story combat and never marks offscreen enemies', () => {
    const { ctx, support, damage } = setup(enemy(0, 50), enemy(400));
    expect(support.target).toBeNull();
    ctx.game.practice = true;
    support.update(3);
    expect(support.active).toBe(false);
    ctx.game.practice = false;
    Object.assign(ctx.story, { prologueActive: true });
    support.update(3);
    expect(support.active).toBe(false);
    Object.assign(ctx.story, { prologueActive: false, enabled: false });
    support.update(3);
    expect(support.active).toBe(false);
    ctx.story.enabled = true;
    ctx.enemies.state = 'intermission';
    support.update(3);
    expect(support.mode).toBeNull();
    expect(damage).not.toHaveBeenCalled();
  });
});
