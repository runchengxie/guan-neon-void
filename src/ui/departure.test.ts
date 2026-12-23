import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { RuntimeContext } from '../types/runtime.js';
import { buildPort, orbitalDetail } from './departure.js';

function setup() {
  const scene = new THREE.Scene();
  const port = buildPort(scene);
  const [carrier, deck] = scene.children;
  const ctx = {
    game: { state: 'playing', autoTest: false },
    enemies: { state: 'intermission', stateT: 2.2 },
    settings: { quality: 'high', theme: 'dark' },
    player: { pos: new THREE.Vector3(), dashKick: 0 },
  } as unknown as RuntimeContext;
  const update = (dt = 0) => port.update(ctx, dt, orbitalDetail(ctx.settings));
  port.reset();
  return { ctx, carrier, deck, update, reset: port.reset };
}

describe('departure and carrier', () => {
  it('skips the extra full-screen layer and gantry on software WebGL', () => {
    const { ctx } = setup();
    expect(orbitalDetail(ctx.settings, false)).toBe(true);
    expect(orbitalDetail(ctx.settings, true)).toBe(false);
  });

  it('uses one populated launch batch, then clears it before combat and later intermissions', () => {
    const { ctx, deck, update } = setup();
    update();
    expect(deck.visible).toBe(true);
    expect(deck).toBeInstanceOf(THREE.InstancedMesh);
    const mesh = deck as THREE.InstancedMesh;
    expect(mesh.count).toBe(mesh.instanceMatrix.count);
    expect(mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true);
    ctx.enemies.stateT = 1.7;
    update();
    expect(deck.position.z).toBeCloseTo(15);
    ctx.enemies.state = 'active';
    update();
    expect(deck.visible).toBe(false);
    ctx.enemies.state = 'intermission';
    ctx.enemies.stateT = 2.2;
    update();
    expect(deck.visible).toBe(false);
  });

  it('keeps the launch lane disposable on a dash, training start or turn', () => {
    const { ctx, deck, update, reset } = setup();
    for (const input of ['dash', 'turn', 'tutorial']) {
      reset();
      ctx.player.dashKick = input === 'dash' ? 1 : 0;
      ctx.player.pos.x = input === 'turn' ? 3 : 0;
      ctx.enemies.state = input === 'tutorial' ? 'idle' : 'intermission';
      update();
      expect(deck.visible).toBe(false);
      ctx.player.pos.x = ctx.player.dashKick = 0;
      ctx.enemies.state = 'intermission';
      update();
      expect(deck.visible).toBe(false);
    }
  });

  it('can change detail during a paused launch without advancing either object', () => {
    const { ctx, carrier, deck, update } = setup();
    ctx.enemies.stateT = 1.9;
    update(0.3);
    const origin = carrier.position.clone();
    const departure = deck.position.clone();
    ctx.game.state = 'paused';
    ctx.settings.quality = 'low';
    update();
    expect(deck.visible || carrier.visible).toBe(false);
    ctx.settings.quality = 'ultra';
    update();
    expect(deck.visible && carrier.visible).toBe(true);
    expect(carrier.position.equals(origin)).toBe(true);
    expect(deck.position.equals(departure)).toBe(true);
  });

  it('hides both objects for the low preset and the paper theme', () => {
    const { ctx, carrier, deck, update } = setup();
    ctx.settings.quality = 'low';
    update();
    expect(deck.visible || carrier.visible).toBe(false);
    ctx.settings.quality = 'high';
    ctx.settings.theme = 'light';
    update();
    expect(deck.visible || carrier.visible).toBe(false);
  });

  it('keeps the flyby outside the arena and repeats the starting pose on retry', () => {
    const { carrier, update, reset } = setup();
    const origin = new THREE.Vector3();
    update();
    const start = carrier.position.clone();
    for (let sample = 0; sample < 20; sample++) {
      update(5);
      expect(new THREE.Box3().setFromObject(carrier).distanceToPoint(origin)).toBeGreaterThan(1380);
    }
    expect(carrier.position.equals(start)).toBe(false);
    reset();
    update();
    expect(carrier.position.equals(start)).toBe(true);
  });
});
