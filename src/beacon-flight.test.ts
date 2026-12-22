import { Quaternion, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BeaconFlight, crossesGate } from './beacon-flight.js';
import { steerDelta } from './control-mode.js';
import { Player } from './player.js';

const forward = new Vector3(0, 0, -1);

function fixture() {
  const pos = new Vector3();
  const ship = { quaternion: new Quaternion() };
  const state = {
    game: { state: 'playing', pendingUpgrade: false, autoTest: false },
    player: { pos, ship, dead: false },
    story: { enabled: true, prologueActive: false },
    enemies: { state: 'intermission' as 'intermission' | 'active', wave: 1, waveBonus: 300 },
    env: { asteroids: [] as { active: boolean; radius: number; group: { position: Vector3 } }[] },
  };
  const flight = new BeaconFlight();
  return { ...state, flight, tick: () => flight.update(state) };
}

describe('chapter beacons', () => {
  it('sweeps the forward crossing point, including the rim but not a backward or grazing pass', () => {
    const center = new Vector3(0, 0, -50);
    const start = new Vector3(0, 0, -40);
    const end = new Vector3(26, 0, -60);
    expect(crossesGate(start, end, center, forward)).toBe(true);
    expect(crossesGate(end, start, center, forward)).toBe(false);
    expect(crossesGate(start, end.setX(27), center, forward)).toBe(false);
    expect(crossesGate(center, center, center, forward)).toBe(false);
    expect(crossesGate(start, center, center, forward)).toBe(true);
    expect(crossesGate(center, end, center, forward)).toBe(false);
  });

  it('offers six distinct, fixed courses within five seconds of slow cruise', () => {
    const routes = new Set<string>();
    for (const wave of [1, 6, 11, 16, 21, 26]) {
      const { flight, enemies, player, tick } = fixture();
      enemies.wave = wave;
      player.ship.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
      tick();
      expect(flight.active).toBe(true);
      const [first, second] = flight.gates;
      routes.add(second.toArray().join());
      expect(first.x).toBeCloseTo(-50);
      expect(first.length() + first.distanceTo(second)).toBeLessThan(34 * 0.88 * 4.5);
      player.ship.quaternion.identity();
      player.pos.copy(first);
      expect(tick()).toBe(1);
      player.pos.copy(second);
      expect(tick()).toBe(2);
      expect(tick()).toBe(0);
      expect(flight.active).toBe(false);
    }
    expect(routes.size).toBe(6);
  });

});

describe('beacon lifecycle and controls', () => {
  it('waits through upgrades, freezes on pause, and closes before the next wave', () => {
    const { flight, game, enemies, player, tick } = fixture();
    game.pendingUpgrade = true;
    tick();
    expect(flight.active).toBe(false);
    game.pendingUpgrade = false;
    game.state = 'upgrade';
    tick();
    expect(flight.active).toBe(false);
    game.state = 'playing';
    tick();
    player.pos.copy(flight.gates[0]);
    game.state = 'paused';
    expect(tick()).toBe(0);
    game.state = 'playing';
    expect(tick()).toBe(1);
    enemies.state = 'active';
    player.pos.copy(flight.gates[1]);
    expect(tick()).toBe(0);
    expect(flight.active).toBe(false);
  });

  it.each([0.88, 1, 1.14])('reaches each pair with joystick steering at cruise speed ×%s', speedMul => {
    const dt = 1 / 30;
    for (const wave of [1, 6, 11, 16, 21, 26]) {
      const { flight, enemies, player, tick } = fixture();
      enemies.wave = wave;
      const mouse = { dx: 0, dy: 0 };
      // Run actual steering and throttle without loading the ship renderer.
      const pilot: Player = Object.assign(Object.create(Player.prototype), player, {
        speedMul, vel: forward.clone().multiplyScalar(34 * speedMul),
        smx: 0, smy: 0, rollVel: 0, model: { rotation: new Vector3() },
        ctx: { input: { down: () => false, consumeMouse: () => mouse } },
      });
      tick();
      let passed = 0;
      for (let frame = 0; frame < 150 && flight.active; frame++) {
        const target = flight.gates[flight.next].clone().sub(player.pos)
          .applyQuaternion(player.ship.quaternion.clone().invert()).normalize();
        const gain = Math.min(8, 1 / Math.hypot(target.x, target.y));
        mouse.dx = steerDelta(target.x * gain, dt);
        mouse.dy = steerDelta(-target.y * gain, dt);
        pilot.updateRotation(dt);
        pilot.updateThrottle(dt);
        passed = tick();
      }
      expect(passed, `wave ${wave}`).toBe(2);
    }
  });

  it('does not spawn during a jump countdown, after a miss or after death', () => {
    const { flight, enemies, player, tick } = fixture();
    enemies.waveBonus = 0;
    tick();
    expect(flight.active).toBe(false);
    enemies.waveBonus = 300;
    tick();
    expect(flight.active).toBe(true);
    player.pos.set(50, 0, -60);
    expect(tick()).toBe(0);
    expect(flight.active).toBe(false);
    player.pos.copy(flight.gates[1]);
    expect(tick()).toBe(0);
    flight.reset();
    tick();
    expect(flight.active).toBe(true);
    player.dead = true;
    tick();
    expect(flight.active).toBe(false);
  });

  it('skips unsafe lanes and allows a clean restart without rerolling', () => {
    const { flight, env, player, tick } = fixture();
    env.asteroids.push({ active: true, radius: 10, group: { position: new Vector3(0, 0, -80) } });
    tick();
    expect(flight.active).toBe(false);
    env.asteroids[0].active = false;
    tick();
    expect(flight.active).toBe(false);
    flight.reset();
    player.pos.z = -960;
    tick();
    expect(flight.active).toBe(false);
    flight.reset();
    player.pos.z = 0;
    tick();
    expect(flight.active).toBe(true);
  });

  it('ignores solo, tutorial, chapter countdown and non-opening waves without random draws', () => {
    const { flight, story, enemies, game, tick } = fixture();
    const random = vi.spyOn(Math, 'random');
    try {
      story.enabled = false;
      tick();
      story.enabled = true;
      story.prologueActive = true;
      tick();
      story.prologueActive = false;
      game.autoTest = true;
      tick();
      game.autoTest = false;
      for (const wave of [0, 2, 5, 10, 25, 30, 31]) {
        enemies.wave = wave;
        tick();
        expect(flight.active).toBe(false);
      }
      enemies.wave = 1;
      tick();
      expect(flight.active).toBe(true);
      expect(random).not.toHaveBeenCalled();
    } finally {
      random.mockRestore();
    }
  });
});
