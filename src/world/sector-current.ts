import { Vector3 } from 'three';
import { segmentSphereHit } from '../combat/collision.js';
import type { RuntimeContext } from '../types/runtime.js';

// Offsets in the pilot's view, at normal cruise. Even the widest arc fits portrait play.
export const CURRENTS = [
  [-29, 0, 0x6efff7],
  [30, 12, 0xffc047],
  [0, 37, 0xff94ed],
  [0, -39, 0x7abfff],
  [-31, 28, 0xb7ff6e],
  [31, -29, 0xff8347],
] as const;
export const REACH = 21;

type Pilot = Pick<RuntimeContext['player'], 'pos' | 'vel' | 'dead' | 'speedMul'> & {
  ship: Pick<RuntimeContext['player']['ship'], 'quaternion'>;
};
interface Combat {
  game: Pick<RuntimeContext['game'], 'state' | 'autoTest' | 'practice'>;
  story: Pick<RuntimeContext['story'], 'enabled' | 'prologueActive'>;
  enemies: Pick<RuntimeContext['enemies'], 'wave' | 'state'>;
  player: Pilot;
  env: { asteroids: readonly { active: boolean; radius: number; group: { position: Vector3 } }[] };
}

function clear(origin: Vector3, delta: Vector3, rocks: Combat['env']['asteroids']) {
  for (const rock of rocks) {
    if (!rock.active) continue;
    const p = rock.group.position;
    // Eight seconds of asteroid drift plus room to approach the far side.
    if (segmentSphereHit(origin.x, origin.y, origin.z, delta.x, delta.y, delta.z,
      p.x, p.y, p.z, rock.radius + REACH + 20) >= 0) return false;
  }
  return true;
}

export class SectorCurrent {
  readonly center = new Vector3();
  private readonly start = new Vector3();
  private readonly delta = new Vector3();
  private wave = 0;
  private timer = 0;
  active = false;
  sector = 0;

  reset() {
    this.wave = 0;
    this.active = false;
  }

  private place({ player, env }: Combat) {
    const [x, y] = CURRENTS[this.sector];
    const range = Math.max(132, 105 * player.speedMul, 1.85 * player.vel.length());
    this.delta.set(x, y, -132).multiplyScalar(range / 132).applyQuaternion(player.ship.quaternion);
    this.center.addVectors(player.pos, this.delta);
    if (this.center.lengthSq() > 1030 ** 2 || !clear(player.pos, this.delta, env.asteroids)) return false;
    this.start.copy(player.pos);
    this.active = true;
    this.timer = 8;
    return true;
  }

  update(ctx: Combat, dt: number) {
    const { game, story, enemies, player } = ctx;
    if (!story?.enabled || story.prologueActive || game.practice || game.autoTest || player.dead ||
      enemies.state !== 'active' || enemies.wave < 1 || enemies.wave > 30) {
      this.active = false;
      return;
    }
    if (game.state !== 'playing') return;
    if (this.wave !== enemies.wave) {
      this.wave = enemies.wave;
      this.sector = Math.floor((this.wave - 1) / 5);
      this.timer = 1.5;
      this.active = false;
    }
    this.timer -= dt;
    if (!this.active) {
      if (this.timer > 0) return;
      this.timer = 0.5;
      if (this.place(ctx)) return 'appeared';
      return;
    }
    const a = this.start, p = this.center;
    const d = this.delta.subVectors(player.pos, a);
    if (segmentSphereHit(a.x, a.y, a.z, d.x, d.y, d.z, p.x, p.y, p.z, REACH) >= 0) {
      this.active = false;
      this.timer = Infinity; // One claim per wave, including long boss fights.
      return 'claimed';
    }
    a.copy(player.pos);
    if (this.timer <= 0) {
      this.active = false;
      this.timer = 2;
    }
  }
}

type Resources = Pick<RuntimeContext['player'], 'shield' | 'maxShield' | 'strikeCharge' | 'maxStrikeCharge'
  | 'novaCd' | 'dashCd' | 'iframes' | 'hp' | 'maxHp'>;

export function collectCurrent(p: Resources, sector: number) {
  if (sector === 0 && p.shield < p.maxShield) p.shield = Math.min(p.maxShield, p.shield + 25);
  else if (sector === 1 && p.strikeCharge < p.maxStrikeCharge) p.strikeCharge = Math.min(p.maxStrikeCharge, p.strikeCharge + 30);
  else if (sector === 2 && p.novaCd > 0) p.novaCd = Math.max(0, p.novaCd - 8);
  else if (sector === 3 && p.dashCd > 0) p.dashCd = 0;
  else if (sector === 5 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + 20);
  else {
    p.iframes = Math.max(p.iframes, sector === 4 ? 4 : 2);
    if (sector !== 4) return 6;
  }
  return sector;
}
