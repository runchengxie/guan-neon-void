import * as THREE from 'three';
import { clamp } from '../core/utils.js';
import { maneuverPort } from '../models/airframes.js';
import type { Plume } from '../models/hull-finish.js';
import type { Player } from './player.js';

const pos = new THREE.Vector3();
const vel = new THREE.Vector3();
// Effects.emit copies into the existing particle buffer before returning.
const jet = { pos, vel, count: 2, size: 1.65, sizeJitter: 0.18, spread: 1.5, color: [1.3, 3, 4], life: 0.095, lifeJitter: 0.1, drag: 0 };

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
    // Both the stick and mouse feed pixel deltas. Compare rates across refresh rates.
    const rate = 1 / Math.max(dt, 0.004);
    const turn = Math.hypot(p.smx, p.smy) * rate;
    if (!reverse && Math.abs(p.rollVel) < 0.35 && turn < 40) return;
    this.nextJet = 1 / 30;
    const [x, y, z] = maneuverPort(p.variantId);
    // Opposing fore/aft jets form a yaw couple. Pitch reverses on the
    // Striker, whose valves sit forward of the center of mass.
    const gain = rate / Math.max(120, turn) * clamp(9 + turn * 0.02, 0, 21);
    const yaw = p.smx * gain;
    const pitch = -Math.sign(z) * p.smy * gain;
    for (let side = -1; side <= 1; side += 2) {
      const axial = reverse ? -19 - side * yaw * 0.5 : -side * yaw;
      vel.set(side * Math.abs(yaw) * 0.65, pitch - side * p.rollVel * 6, axial);
      const outlet = axial < -2 ? -0.1 : axial > 2 ? 0.81 : 0.16;
      pos.set(x * side, y, z + outlet).addScaledVector(vel, 0.014);
      model.localToWorld(pos);
      vel.applyQuaternion(model.quaternion).applyQuaternion(p.ship.quaternion).add(p.vel);
      p.fx.emit(jet);
    }
  }
}
