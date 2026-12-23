import { Quaternion, Scene, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { lines, t } from '../i18n.js';
import type { RuntimeContext } from '../types/runtime.js';
import { collectCurrent, REACH, SectorCurrent } from './sector-current.js';
import { createSectorField } from './sector-field.js';

function fixture(wave = 1) {
  const current = new SectorCurrent();
  const story = { enabled: true, prologueActive: false };
  const state: Parameters<SectorCurrent['update']>[0] = {
    game: { state: 'playing', practice: false, autoTest: false },
    story,
    enemies: { wave, state: 'active' },
    env: { asteroids: [] },
    player: {
      ship: { quaternion: new Quaternion() }, pos: new Vector3(), dead: false,
      vel: new Vector3(0, 0, -34), speedMul: 1,
    },
  };
  return { ...state, story, current, tick: (dt = 1.5) => current.update(state, dt) };
}

describe('sector routes', () => {
  it('awards the visible field once, reuses it across sectors and hides it in practice', () => {
    const scene = new Scene();
    const field = createSectorField(scene);
    const state = fixture(1);
    const player = { ...state.player, shield: 10, maxShield: 80, iframes: 0 };
    const toast = vi.fn();
    const ring = vi.fn();
    const ctx = {
      ...state, player, time: 0, settings: { theme: 'dark' }, hud: { toast }, fx: { ring },
    } as unknown as RuntimeContext;
    const [halo] = scene.children;
    expect(halo.visible).toBe(false);
    field.update(ctx, 1.5);
    expect(halo.visible).toBe(true);
    const effects = lines('crew.current.effects');
    expect(effects).toHaveLength(7);
    expect(toast).toHaveBeenCalledWith(t('crew.current.hint', { effect: effects[0] }), expect.any(Number));
    player.pos.copy(halo.position);
    field.update(ctx, 0.05);
    expect(halo.visible).toBe(false);
    expect(player.shield).toBe(35);
    expect(toast).toHaveBeenLastCalledWith(effects[0], expect.any(Number));
    field.update(ctx, 20);
    expect(ring).toHaveBeenCalledTimes(1);
    expect(player.shield).toBe(35);
    state.enemies.wave = 21;
    ctx.settings.theme = 'light';
    field.update(ctx, 1.5);
    expect(scene.children).toHaveLength(1);
    expect(halo.visible).toBe(true);
    expect(toast).toHaveBeenLastCalledWith(t('crew.current.hint', { effect: effects[4] }), expect.any(Number));
    state.game.practice = true;
    player.pos.copy(halo.position);
    field.update(ctx, 0.05);
    expect(halo.visible).toBe(false);
    expect(player.iframes).toBe(0);
    expect(ring).toHaveBeenCalledTimes(1);
  });

  it('offers six deliberate detours in local space, reachable at slow cruise', () => {
    const routes = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const { player, current, tick } = fixture(5 * i + 1);
      player.speedMul = 0.72;
      player.ship.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
      expect(tick()).toBe('appeared');
      const local = current.center.clone().applyQuaternion(player.ship.quaternion.clone().invert());
      expect(Math.hypot(local.x, local.y)).toBeGreaterThan(REACH);
      expect(local.z).toBeLessThan(0);
      expect(local.length() / (34 * player.speedMul)).toBeLessThan(8);
      routes.add(local.toArray().join(','));
    }
    expect(routes.size).toBe(6);
  });

  it('blocks unsafe approaches, retries and gives fast ships time to bank', () => {
    const { player, env, current, tick } = fixture();
    player.pos.z = -920;
    expect(tick()).toBeUndefined();
    player.pos.z = 0;
    env.asteroids = [{ active: true, radius: 9, group: { position: new Vector3(-15, 0, -80) } }];
    expect(tick(0.5)).toBeUndefined();
    env.asteroids = [];
    player.vel.z = -200;
    expect(tick(0.5)).toBe('appeared');
    expect(current.center.length()).toBeGreaterThan(350);
  });

  it('sweeps a fast crossing once per wave and clears the reward on restart', () => {
    const { player, enemies, tick, current } = fixture(5);
    expect(tick()).toBe('appeared');
    player.pos.copy(current.center).multiplyScalar(2);
    expect(tick(0.05)).toBe('claimed');
    expect(tick(60)).toBeUndefined();
    enemies.wave++;
    expect(tick()).toBe('appeared');
    expect(current.sector).toBe(1);
    current.reset();
    expect(current.active).toBe(false);
    expect(tick()).toBe('appeared');
  });

  it('freezes on pause, relocates a missed field and clears it at intermission', () => {
    const { current, tick, game, enemies, player } = fixture();
    tick();
    game.state = 'paused';
    tick(30);
    expect(current.active).toBe(true);
    game.state = 'playing';
    tick(8);
    expect(current.active).toBe(false);
    player.pos.z = -200;
    expect(tick(2)).toBe('appeared');
    expect(current.center.z).toBeLessThan(-200);
    enemies.state = 'intermission';
    tick();
    expect(current.active).toBe(false);
  });

  it('does not spawn during lessons, solo, practice, automation or death', () => {
    const { game, story, tick, player } = fixture(30);
    story.prologueActive = true;
    expect(tick()).toBeUndefined();
    story.prologueActive = false;
    story.enabled = false;
    expect(tick()).toBeUndefined();
    story.enabled = true;
    game.practice = true;
    expect(tick()).toBeUndefined();
    game.practice = false;
    game.autoTest = true;
    expect(tick()).toBeUndefined();
    game.autoTest = false;
    player.dead = true;
    expect(tick()).toBeUndefined();
    player.dead = false;
    expect(tick()).toBe('appeared');
  });
});

it('caps each resource and grants protection when the normal reward would be wasted', () => {
  const p = {
    shield: 70, maxShield: 80, strikeCharge: 65, maxStrikeCharge: 100,
    novaCd: 11, dashCd: 1, iframes: 0, hp: 92, maxHp: 100,
  };
  for (let i = 0; i < 6; i++) expect(collectCurrent(p, i)).toBe(i);
  expect(p).toMatchObject({ shield: 80, strikeCharge: 95, novaCd: 3, dashCd: 0, iframes: 4, hp: 100 });
  expect(collectCurrent(p, 3)).toBe(6);
  expect(p.iframes).toBe(4);
  p.iframes = 0;
  expect(collectCurrent(p, 5)).toBe(6);
  expect(p.iframes).toBe(2);
});
