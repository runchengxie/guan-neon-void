import { describe, expect, it } from 'vitest';
import type { Power, Role } from './contract.js';
import { COST, FleetSim, upgradeCost } from './sim.js';

const systems: Power[] = ['hangar', 'weapons', 'shield', 'engines'];

describe('carrier navigation', () => {
  it('moves through three axes with inertia and keeps a stunned contact in world space', () => {
    const s = new FleetSim();
    const enemy = s.enemies[0];
    // Keep the scout in the simulation through three automatic turret hits.
    enemy.hp = enemy.maxHp = 100;
    const initial = { ...enemy };
    s.use('emp');
    s.keys.add('KeyW');
    s.keys.add('KeyD');
    s.keys.add('KeyE');
    for (let i = 0; i < 60; i++) s.step(1 / 60);
    expect(s.enemies).toContain(enemy);
    expect(s.position.z).toBeGreaterThan(1);
    expect(s.position.y).toBeLessThan(0);
    expect(s.position.x).toBeGreaterThan(0);
    expect(Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z)).toBeLessThanOrEqual(9);
    for (const axis of ['x','y','z'] as const) {
      expect(enemy[axis] + s.position[axis]).toBeCloseTo(initial[axis]);
    }
    s.keys.clear();
    const speed = s.velocity.z;
    s.step(0.02);
    expect(s.velocity.z).toBeGreaterThan(0);
    expect(s.velocity.z).toBeLessThan(speed);
  });

  it('keeps a focus order when firing elsewhere and clears it on empty space', () => {
    const s = new FleetSim();
    const e = s.enemies[0];
    s.focus(e.x, e.y, e.z);
    expect(s.target).toBe(e.id);
    expect(s.cooldown.main).toBe(0);
    expect(s.fire(0, 0, 0, false)).toBe(true);
    expect(s.target).toBe(e.id);
    s.focus(0, 0, 0);
    expect(s.target).toBeNull();
  });

  it('requires altitude alignment for the main gun', () => {
    const s = new FleetSim();
    const e = s.enemies[0];
    e.z = 40;
    const hp = e.hp;
    s.fire(e.x, e.y);
    expect(e.hp).toBe(hp);
    s.cooldown.main = 0;
    s.fire(e.x, e.y, e.z);
    expect(e.hp).toBeLessThan(hp);
  });

});

describe('carrier operations', () => {
  it('launches only affordable aircraft and never exceeds upgraded deck space', () => {
    const s = new FleetSim();
    s.alloy = COST.bomber - 1;
    expect(s.build('bomber')).toBe(false);
    s.alloy++;
    expect(s.build('bomber')).toBe(true);
    expect(s.alloy).toBe(0);
    s.alloy = 1000;
    for (const role of ['repair', 'jammer', 'salvage'] as const) expect(s.build(role)).toBe(true);
    const balance = s.alloy;
    expect(s.build('fighter')).toBe(false);
    expect(s.alloy).toBe(balance);
    expect(s.upgrade('hangar')).toBe(false);
    s.tech = 20;
    for (let i = 0; i < 5; i++) expect(s.upgrade('hangar')).toBe(true);
    expect(s.capacity).toBe(16);
    expect(s.tech).toBe(0);
    expect(upgradeCost(5)).toBe(Infinity);
    s.tech = 100;
    expect(s.upgrade('hangar')).toBe(false);
    expect(s.build('fighter')).toBe(true);
  });

  it('conserves power and preserves a minimum allocation to each system', () => {
    const s = new FleetSim();
    for (const key of systems) {
      for (let i = 0; i < 6; i++) s.allocate(key);
      expect(s.power[key]).toBe(55);
      expect(Math.min(...Object.values(s.power))).toBeGreaterThanOrEqual(5);
      expect(Object.values(s.power).reduce((a, b) => a + b)).toBe(100);
    }
  });

  it('docks damaged planes and relaunches even with an empty alloy reserve', () => {
    const s = new FleetSim();
    const plane = s.allies[0];
    plane.hp = 10;
    plane.x = 55;
    s.alloy = 0;
    s.step(0.02);
    expect(plane.returning).toBe(true);
    expect(plane.x).toBeLessThan(55);
    for (let i = 0; i < 280; i++) s.step(0.02);
    expect(plane.returning).toBe(false);
    expect(plane.hp).toBe(plane.maxHp);
  });

  it('allows focus changes during cooldown and never rewards a dead target twice', () => {
    const s = new FleetSim();
    const e = s.enemies[0];
    expect(s.fire(0, 0)).toBe(true);
    expect(s.fire(e.x, e.y)).toBe(false);
    expect(s.target).toBe(e.id);
    expect(s.use('barrage')).toBe(true);
    expect(s.target).toBeNull();
    expect(s.use('barrage')).toBe(false);
    s.step(0.02);
    expect(s.kills).toBe(1);
    const balance = s.alloy;
    s.allies[0].hp = 10;
    s.allies[0].x = 25;
    expect(s.use('recall')).toBe(true);
    expect(s.alloy).toBeGreaterThan(balance);
    expect(s.allies[0].x).toBe(0);
    s.hull -= 40;
    s.use('repair');
    expect(s.hull).toBe(s.maxHull);
    expect(s.allies[0].hp).toBe(s.allies[0].maxHp);
  });

  it('holds the enemy fleet during EMP then resumes movement', () => {
    const s = new FleetSim();
    const e = s.enemies[0];
    e.hp = 1000;
    const x = e.x;
    s.use('emp');
    for (let i = 0; i < 190; i++) s.step(0.02);
    expect(e.x).toBe(x);
    for (let i = 0; i < 20; i++) s.step(0.02);
    expect(e.x).not.toBe(x);
  });

  it('freezes combat and commands on hull loss', () => {
    const s = new FleetSim();
    for (let i = 0; i < 180 * 60 && s.status === 'running'; i++) s.step(1 / 60);
    expect(s.status).toBe('lost');
    expect(s.hull).toBe(0);
    const before = JSON.stringify(s);
    s.step(0.02);
    s.use('repair');
    s.build('repair');
    s.fire(0, 0);
    s.allocate('weapons');
    s.upgrade('weapons');
    s.decide(false);
    expect(JSON.stringify(s)).toBe(before);
  });
});

// Issue only public bridge commands every half second. No injected income or damage.
function command(s: FleetSim) {
  const deck: Role[] = ['salvage', 'repair', 'interceptor', 'bomber', 'jammer', 'fighter', 'bomber'];
  s.build(deck[s.allies.length - 2] ?? 'fighter');
  for (const k of [...systems].sort((a, b) => s.upgrades[a] - s.upgrades[b])) {
    if (s.upgrade(k)) break;
  }
  const target = s.enemies.find(e => e.boss) ?? s.enemies[0];
  if (target && !s.cooldown.main) s.fire(target.x, target.y);
  if (s.enemies.length >= 3) s.use('barrage');
  if (s.shield < s.maxShield * 0.85) s.use('emp');
  if (s.hull < 520) s.use('repair');
}

it('reaches six bosses, offers retirement and runs ten minutes within pool limits', () => {
  const s = new FleetSim();
  const bosses = new Set<number>();
  let choices = 0, peakShips = 0, peakShots = 0;
  for (let i = 0; i < 600 * 60; i++) {
    if (s.status === 'choice') {
      choices++;
      expect(s.wave).toBe(30);
      const time = s.time;
      s.step(0.02);
      expect(s.time).toBe(time);
      const retired = Object.assign(new FleetSim(), s);
      retired.decide(true);
      retired.step(0.02);
      expect(retired.status).toBe('retired');
      expect(retired.time).toBe(time);
      s.decide(false);
    }
    if (i % 30 === 0) command(s);
    s.step(1 / 60);
    peakShips = Math.max(peakShips, s.enemies.length);
    peakShots = Math.max(peakShots, s.shots.length);
    for (const e of s.enemies) if (e.boss) bosses.add(e.boss);
  }
  expect(choices).toBe(1);
  expect([...bosses]).toEqual([1, 2, 3, 4, 5, 6]);
  expect(s.time).toBeCloseTo(600);
  expect(s.status).toBe('running');
  expect(s.wave).toBeGreaterThan(30);
  expect(peakShips).toBeLessThanOrEqual(24);
  expect(peakShots).toBeLessThanOrEqual(80);
});
