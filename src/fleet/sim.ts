import type { FleetState, Point, Power, Role, Shot, Skill, Unit, Upgrade } from './contract.js';

export const COST: Record<Role, number> = {
  interceptor: 36, fighter: 48, bomber: 68, repair: 58, salvage: 42, jammer: 62,
};

export function upgradeCost(level: number) {
  return level >= 5 ? Infinity : 2 + level;
}

const systems: Power[] = ['weapons', 'shield', 'hangar', 'engines'];
const skills = ['barrage', 'repair', 'recall', 'emp', 'main'] as const;
const life = { laser: 0.16, bullet: 0.19, missile: 0.48, rail: 0.3, main: 0.42, emp: 0.8, blast: 0.35 };
const origin = { x: 0, y: 0, z: 0 };
const distance = (a: Point, b = origin) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const enemyTypes = ['scout', 'gunship', 'ram', 'bomber'] as const;
type Hostile = typeof enemyTypes[number] | 'boss';
interface Vessel extends Unit {
  timer: number;
  age: number;
  cycle: number;
}
interface Plane extends Vessel { kind: Role }
interface Raider extends Vessel { kind: Hostile }

function steer(ship: Vessel, x: number, y: number, step: number, z = 0) {
  const dx = x - ship.x, dy = y - ship.y;
  const fraction = Math.min(1, step / Math.max(0.001, Math.hypot(dx, dy, z - ship.z)));
  ship.angle = Math.atan2(dy, dx);
  ship.x += dx * fraction;
  ship.y += dy * fraction;
  ship.z += (z - ship.z) * fraction;
}

export class FleetSim implements FleetState {
  time = 0;
  position = { ...origin };
  velocity = { ...origin };
  keys = new Set<string>();

  // Keep combat coordinates relative to the deck, including trails already in flight.
  private cruise(dt: number) {
    const axis = (a: string, b: string) => Number(this.keys.has(a)) - Number(this.keys.has(b));
    const x = axis('KeyD','KeyA'), y = axis('KeyS','KeyW'), z = axis('KeyE','KeyQ');
    const speed = (7 + this.power.engines * 0.08 + this.upgrades.engines * 0.5) / Math.max(1, Math.hypot(x,y,z));
    const v = this.velocity;
    const k = 1 - Math.exp(-3 * dt);
    v.x += (speed * x - v.x) * k;
    v.y += (speed * y - v.y) * k;
    v.z += (speed * z - v.z) * k;
    const dx = v.x * dt, dy = v.y * dt, dz = v.z * dt;
    this.position.x += dx;
    this.position.y += dy;
    this.position.z += dz;
    for (const group of [this.allies, this.enemies, this.shots]) {
      for (const u of group) {
        u.x -= dx;
        u.y -= dy;
        u.z -= dz;
      }
    }
    for (const shot of this.shots) {
      shot.tx -= dx;
      shot.ty -= dy;
      shot.tz -= dz;
    }
  }

  wave = 1;
  status: FleetState['status'] = 'running';
  hull = 600;
  maxHull = 600;
  shield = 180;
  maxShield = 180;
  alloy = 120;
  tech = 0;
  capacity = 6;
  kills = 0;
  power = { weapons: 25, shield: 25, hangar: 25, engines: 25 };
  upgrades = { weapons: 0, shield: 0, hangar: 0, engines: 0 };
  cooldown = { barrage: 0, repair: 0, recall: 0, emp: 0, main: 0 };
  enemies: Raider[] = [];
  allies: Plane[] = [];
  shots: Shot[] = [];
  target: number | null = null;
  private nextId = 1;
  private pending = 0;
  private spawnIn = 0;
  private breakTime = 0;
  private turret = 0;
  private salvo = 0;
  private stun = 0;
  private scrap = 0;
  private jam = 0;

  constructor() {
    this.launch('interceptor');
    this.launch('fighter');
    this.startWave();
  }

  private launch(kind: Role) {
    const hp = kind === 'bomber' ? 100 : 70;
    this.allies.push({ id: this.nextId++, kind, x: 0, y: 0, z: 0, angle: 0, hp, maxHp: hp,
      timer: 0, age: 0, cycle: 0, returning: false });
  }

  build(role: Role) {
    if (this.status !== 'running' || this.allies.length >= this.capacity || !(this.alloy >= COST[role])) return false;
    this.alloy -= COST[role];
    this.launch(role);
    return true;
  }

  allocate(key: Power) {
    if (this.status !== 'running' || this.power[key] >= 55 || !systems.includes(key)) return;
    let source = systems[0] === key ? systems[1] : systems[0];
    for (const k of systems) {
      if (k !== key && this.power[k] > this.power[source]) source = k;
    }
    this.power[source] -= 10;
    this.power[key] += 10;
  }

  upgrade(key: Upgrade) {
    const cost = upgradeCost(this.upgrades[key]);
    if (this.status !== 'running' || !(this.tech >= cost)) return false;
    this.tech -= cost;
    this.upgrades[key]++;
    if (key === 'hangar') this.capacity += 2;
    if (key === 'shield') {
      this.maxShield += 45;
      this.shield += 45;
    }
    return true;
  }

  private effect(kind: Shot['kind'], a: Point, b: Point, enemy = false) {
    if (this.shots.length >= 80) this.shots.shift();
    this.shots.push({ kind, x: a.x, y: a.y, z: a.z, tx: b.x, ty: b.y, tz: b.z, enemy, life: life[kind] });
  }

  private damage(e: Raider, amount: number) {
    if (e.hp <= 0) return;
    e.hp -= e.boss === 5 && e.age % 6 < 2 ? amount * 0.3 : amount;
    if (e.hp > 0) return;
    e.hp = 0;
    this.kills++;
    this.alloy += e.boss ? 60 : 4;
    this.scrap = Math.min(12, this.scrap + 1);
    this.effect('blast', e, e);
    if (this.target === e.id) this.target = null;
  }

  use(skill: Skill) {
    if (this.status !== 'running' || this.cooldown[skill] !== 0) return false;
    this.cooldown[skill] = { barrage: 22, repair: 30, recall: 24, emp: 20 }[skill];
    if (skill === 'emp') {
      this.stun = 4;
      this.effect('emp', origin, origin);
    } else if (skill === 'barrage') {
      for (const e of this.enemies) {
        this.effect('missile', origin, e);
        this.damage(e, 45 + this.wave * 2);
      }
    } else if (skill === 'repair') {
      this.hull = Math.min(this.maxHull, this.hull + 115);
      for (const a of this.allies) a.hp = Math.min(a.maxHp, a.hp + 40);
    } else {
      this.alloy += 4 * this.scrap;
      this.scrap = 0;
      for (const a of this.allies) {
        if (a.hp < a.maxHp) {
          a.returning = true;
          a.x = a.y = a.z = 0;
          a.hp = Math.min(a.maxHp, a.hp + 35);
        }
      }
    }
    return true;
  }

  private get firepower() {
    return (0.6 + this.power.weapons * 0.016) * (1 + this.upgrades.weapons * 0.22);
  }

  focus(x: number, y: number, z = 0) {
    if (this.status !== 'running' || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
    const aim = { x, y, z };
    let best = 22;
    this.target = null;
    for (const e of this.enemies) {
      const d = distance(e, aim);
      if (e.hp > 0 && d < best) {
        best = d;
        this.target = e.id;
      }
    }
    return true;
  }

  fire(x: number, y: number, z = 0, select = true) {
    if (this.status !== 'running' || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return false;
    if (select) this.focus(x, y, z);
    if (this.cooldown.main > 0) return false;
    const aim = { x, y, z };
    this.cooldown.main = 2.5;
    this.effect('main', origin, aim);
    for (const e of this.enemies) {
      if (distance(e, aim) <= (e.boss ? 20 : 16)) this.damage(e, 75 * this.firepower);
    }
    return true;
  }

  private startWave() {
    this.pending = 5 + Math.floor(this.wave * 0.5);
    this.spawnIn = 0.9;
    if (this.wave % 5 === 0) this.spawn('boss');
    else this.spawn('scout');
  }

  private spawn(kind: Hostile) {
    if (this.enemies.length >= 24) return;
    const id = this.nextId++;
    const dir = id * 2.4;
    const boss = kind === 'boss' ? ((this.wave / 5 - 1) % 6) + 1 : undefined;
    const scale = 1 + Math.max(0, this.wave - 30) * 0.02;
    const hp = scale * (boss ? 430 + this.wave * 82 :
      (32 + this.wave * 3.5) * { scout: 1, gunship: 1.55, bomber: 1.8, ram: 0.85, boss: 1 }[kind]);
    this.enemies.push({ id, kind, boss, x: 94 * Math.cos(dir), y: 94 * Math.sin(dir), z: Math.sin(dir * 2) * 10,
      angle: dir + Math.PI, hp, maxHp: hp, timer: 0.7, age: 0, cycle: 0 });
  }

  decide(retire: boolean) {
    if (this.status !== 'choice') return;
    this.status = retire ? 'retired' : 'running';
  }

  private advance(dt: number) {
    if (this.breakTime > 0) {
      this.breakTime -= dt;
      if (this.breakTime <= 0) {
        this.wave++;
        this.startWave();
      }
    } else if (this.pending > 0) {
      this.spawnIn -= dt;
      if (this.spawnIn <= 0 && this.enemies.length < 24) {
        this.spawn(enemyTypes[(this.pending + this.wave) % Math.min(this.wave + 1, 4)]);
        this.pending--;
        this.spawnIn = Math.max(0.56, 1.36 - this.wave * 0.025);
      }
    } else if (!this.enemies.length) {
      this.tech += this.wave % 5 === 0 ? 5 : 2;
      this.alloy += 18;
      this.breakTime = 3;
      if (this.wave === 30) this.status = 'choice';
    }
  }

  private aim(from: Point, kind?: Role) {
    let target: Raider | undefined;
    let best = Infinity;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      if (e.id === this.target) return e;
      const priority = (kind === 'bomber' && e.boss) || (kind === 'interceptor' && e.kind === 'ram');
      const rank = distance(e, from) - (priority ? 100 : 0);
      if (rank < best) {
        best = rank;
        target = e;
      }
    }
    return target;
  }

  private dock(a: Plane, speed: number, dt: number) {
    steer(a, 0, 0, speed * 40);
    if (distance(a) >= 6) return;
    // Keep a reserve for the next launch. A missing part never strands a plane.
    if (a.hp < a.maxHp - 25 && this.alloy >= 120) {
      this.alloy -= 20;
      a.hp += 25;
    }
    a.hp = Math.min(a.maxHp, a.hp + dt * (12 + this.power.hangar * 0.24 + this.upgrades.hangar * 3));
    if (a.hp === a.maxHp) a.returning = false;
  }

  private sortie(a: Plane, dt: number) {
    a.timer -= dt;
    const speed = (0.75 + this.power.engines / 100 + this.upgrades.engines * 0.12) * dt;
    if (a.hp <= a.maxHp * 0.32) a.returning = true;
    if (a.returning) return this.dock(a, speed, dt);
    const support = a.kind === 'salvage' || a.kind === 'jammer' || a.kind === 'repair';
    const target = support ? undefined : this.aim(a, a.kind);
    if (!target) {
      const angle = this.time * 0.72 + a.id * 2.4;
      steer(a, Math.cos(angle) * 18, Math.sin(angle) * 18, speed * 34, 4);
      this.support(a, dt);
      return;
    }
    const heavy = a.kind === 'bomber', fast = a.kind === 'interceptor';
    const offset = this.time + a.id * 2.4;
    steer(a, target.x + 8 * Math.cos(offset), target.y + 8 * Math.sin(offset), speed * (heavy ? 24 : fast ? 56 : 40), target.z);
    if (a.timer > 0 || distance(a, target) > (heavy ? 40 : 28)) return;
    a.timer = heavy ? 2.2 : fast ? 0.5 : 0.8;
    this.effect(heavy ? 'missile' : fast ? 'laser' : 'bullet', a, target);
    const damage = heavy ? (target.boss ? 62 : 38) : fast ? 6 : 14;
    this.damage(target, damage * (0.75 + this.power.hangar / 100 + this.upgrades.hangar * 0.1));
  }

  private support(a: Plane, dt: number) {
    if (a.kind === 'repair') this.hull = Math.min(this.maxHull, this.hull + dt * 1.8);
    if (a.kind === 'jammer') this.jam = Math.min(0.45, this.jam + 0.18);
    if (a.kind === 'salvage' && a.timer <= 0 && this.scrap > 0) {
      this.scrap--;
      this.alloy += 7;
      a.timer = 1.6;
    }
  }

  private impact(damage: number) {
    const hit = damage * (1.1 - this.power.engines * 0.004 - this.upgrades.engines * 0.04);
    this.hull = Math.max(0, this.hull - Math.max(0, hit - this.shield));
    this.shield = Math.max(0, this.shield - hit);
  }

  private attack(e: Raider) {
    const power = 1 + this.wave * 0.052;
    e.cycle++;
    if (e.boss === 2 && e.cycle % 2 === 1) this.spawn('scout');
    if (e.boss === 3) this.shield = Math.max(0, this.shield - 16 * power);
    const count = e.boss === 6 ? 5 : e.boss === 1 ? 3 : 1;
    const dmg = e.boss ? (count > 1 ? 11 : 26) : e.kind === 'bomber' ? 24 : 10;
    for (let i = 0; i < count; i++) {
      const a = this.allies[(e.id + e.cycle + i) % this.allies.length];
      const aimPlane = a && !a.returning && (i + e.cycle) % 3 === 0;
      this.effect(e.kind === 'scout' ? 'bullet' : e.boss ? 'rail' : 'missile', e, aimPlane ? a : origin, true);
      if (aimPlane) a.hp = Math.max(1, a.hp - dmg * power);
      else this.impact(dmg * power);
    }
  }

  private raid(e: Raider, dt: number) {
    if (this.stun > 0 || e.hp <= 0) return;
    e.age += dt;
    const ram = e.kind === 'ram';
    const range = ram ? 0 : e.boss === 4 && e.age % 7 > 3 ? 16 : e.kind === 'scout' ? 32 : 54;
    const angle = e.id * 2.4 + e.age * (e.kind === 'scout' ? 0.33 : 0.13);
    steer(e, range * Math.cos(angle), range * Math.sin(angle), dt * (ram ? 23 : e.boss === 4 ? 34 : 15), range * 0.18 * Math.sin(angle));
    if (ram && distance(e) <= 10) {
      this.impact(32 + this.wave * 1.7);
      this.effect('blast', e, e, true);
      e.hp = 0;
      if (this.target === e.id) this.target = null;
    }
    e.timer -= dt * (1 - this.jam);
    if (!ram && e.timer <= 0 && distance(e) < 65) {
      e.timer = e.boss === 4 && range === 16 ? 0.7 : e.boss ? 2.1 : e.kind === 'gunship' ? 1.3 : 2.5;
      this.attack(e);
    }
  }

  step(dt: number) {
    if (this.status !== 'running' || !Number.isFinite(dt) || dt <= 0) return;
    this.time += dt;
    if (this.keys.size || distance(this.velocity) > 0.001) this.cruise(dt);
    this.stun -= dt;
    this.shield = Math.min(this.maxShield, this.shield + dt * (3 + this.power.shield * 0.22 + this.upgrades.shield * 2));
    for (const key of skills) this.cooldown[key] = Math.max(0, this.cooldown[key] - dt);
    for (let i = this.shots.length - 1; i >= 0; i--) {
      this.shots[i].life -= dt;
      if (this.shots[i].life <= 0) this.shots.splice(i, 1);
    }
    this.jam = 0;
    for (const a of this.allies) this.sortie(a, dt);
    this.turret -= dt;
    if (this.turret <= 0) {
      const target = this.aim(origin);
      if (target) {
        this.turret = 0.42;
        const shot = this.salvo++ % 6 === 0 ? 'missile' : distance(target) < 30 ? 'bullet' : 'laser';
        this.effect(shot, origin, target);
        this.damage(target, 12 * this.firepower);
      }
    }
    for (const e of this.enemies) this.raid(e, dt);
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].hp <= 0) this.enemies.splice(i, 1);
    }
    if (this.hull <= 0) this.status = 'lost';
    else this.advance(dt);
  }
}
