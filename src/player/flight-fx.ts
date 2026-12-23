import * as THREE from 'three';
import { clamp } from '../core/utils.js';
import { maneuverPort } from '../models/airframes.js';
import type { Plume } from '../models/hull-finish.js';
import type { Player } from './player.js';

const pos = new THREE.Vector3();
const vel = new THREE.Vector3();
// Effects.emit copies into the existing particle buffer before returning.
const jet = { pos, vel, count: 2, size: 1, spread: 2, color: [0.85, 2, 3], life: 0.095, lifeJitter: 0.1, drag: 0 };

export function discharge(p: Player, mount: number, missile = false) {
  // Only the visual model recoils. Keep the projectile origin and aim stable.
  const model = p.model!;
  model.position.z = Math.max(model.position.z, missile ? 0.27 : 0.13);
  p.fx.flash(model.localToWorld(pos.copy(p.mounts[mount])), missile ? 0xffaa54 : 0x00f6ff, missile ? 2.8 : 2.2);
}

export class FlightFx {
  private nextJet = 0;
  private fault = 0;

  reset(p: Player) {
    this.fault = this.nextJet = 0;
    p.model!.position.z = 0;
    for (const e of p.model!.userData.engines as Plume[]) e.visible = true;
  }

  update(p: Player, dt: number) {
    const model = p.model!;
    model.position.z *= Math.exp(-24 * dt);
    const engine = (model.userData.engines as Plume[])[0];
    if (engine) {
      this.fault = p.hp < p.maxHp * 0.3 ? this.fault - dt : 0;
      if (this.fault < 0) {
        this.fault = 0.83;
        p.fx.sparks(model.localToWorld(pos.copy(engine.position)), 0xff9128, 4);
      }
      engine.visible = this.fault < 0.72;
    }
    this.nextJet -= dt;
    if (this.nextJet > 0) return;
    const reverse = !p.boosting && p.ctx.input.down('KeyS');
    if (!reverse && Math.abs(p.rollVel) < 0.35 && Math.abs(p.smx) + Math.abs(p.smy) < 3) return;
    this.nextJet = 1 / 30;
    const [x, y, z] = maneuverPort(p.variantId);
    for (let side = -1; side <= 1; side += 2) {
      vel.set(clamp(p.smx, -12, 12), -side * p.rollVel * 6 - clamp(p.smy, -12, 12), reverse ? -19 : 0);
      pos.set(x * side, y, z + (reverse ? -0.1 : 0.16)).addScaledVector(vel, 0.014);
      model.localToWorld(pos);
      vel.applyQuaternion(model.quaternion).applyQuaternion(p.ship.quaternion).add(p.vel);
      p.fx.emit(jet);
    }
  }
}
