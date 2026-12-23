import * as THREE from 'three';
import { clamp, damp } from '../core/utils.js';
import type { Player } from './player.js';

// Coordinates are in half-window units at the front face of each plate.
// Project at different depths so the coaming slides past the farther ribs.
function buildFrame() {
  const box = new THREE.BoxGeometry();
  const normal = box.getAttribute('normal');
  const shades = [];
  for (let i = 0; i < normal.count; i++) {
    const k = 0.55 + normal.getY(i) * 0.46 + normal.getZ(i) * 0.25 + normal.getX(i) * 0.22;
    shades.push(k, k, k);
  }
  box.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  const frame = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), 128);
  frame.count = 0;
  frame.frustumCulled = false;
  const part = new THREE.Object3D();
  const paint = new THREE.Color();
  function plate(x: number, y: number, w: number, h: number, z: number, tint: number, angle = 0, depth = 0.035) {
    part.position.set(x * z, y * z, -z - depth / 2);
    part.rotation.z = angle;
    part.scale.set(w * z, h * z, depth);
    part.updateMatrix();
    frame.setMatrixAt(frame.count, part.matrix);
    frame.setColorAt(frame.count++, paint.setHex(tint));
  }
  const dark = 0x101925, steel = 0x405566, trim = 0x8299a8;
  plate(0, -0.97, 2.6, 0.45, 0.78, dark, 0, 0.19);
  plate(0, -0.76, 1.04, 0.16, 0.88, steel);
  plate(0, -0.71, 1.01, 0.035, 0.84, dark);
  plate(0, -0.674, 0.98, 0.008, 0.84, trim);
  const meters: number[] = [];
  for (const s of [-1, 1]) {
    // A tapered arch with an inset channel, reinforced joints and fasteners.
    for (const [x,y,h,a] of [[0.82,0.86,0.65,0.59],[0.95,0.24,0.85,0.105],[0.94,-0.29,0.54,-0.23]]) {
      plate(s*x, y, 0.095, h, 1.18, dark, s*a, 0.085);
      plate(s*x, y, 0.065, h, 1.15, steel, s*a);
      plate(s*x, y, 0.032, h, 1.13, dark, s*a);
      plate(s*(x-0.037), y, 0.007, h, 1.12, trim, s*a);
    }
    for (const y of [0.59,-0.12]) {
      plate(s*0.974, y, 0.13, 0.104, 1.08, steel);
      plate(s*0.945, y, 0.027, 0.032, 1.06, trim, 0.78);
      plate(s*0.945, y, 0.014, 0.017, 1.04, dark, 0.78);
    }
    plate(s*0.78, -0.82, 0.78, 0.55, 0.85, steel, s*0.38, 0.24);
    plate(s*0.8, -0.84, 0.74, 0.53, 0.81, dark, s*0.38);
    plate(s*0.79, -0.533, 0.6, 0.012, 0.8, trim, s*0.38);
    plate(s*0.64, -0.66, 0.39, 0.17, 0.76, steel, s*0.2);
    plate(s*0.64, -0.66, 0.368, 0.143, 0.74, dark, s*0.2);
    for (let i = 0; i < 6; i++) {
      plate(s*(0.857+i*0.025), -0.57+i*0.01, 0.011, 0.083, 0.75, trim, s*0.12);
    }
    meters.push(frame.count);
    for (let i = 0; i < 12; i++) {
      plate(s*(0.493+i*0.027), -0.69+i*0.0055, 0.02, i%3 ? 0.059 : 0.081, 0.72, dark, s*0.2);
    }
  }
  // Refit even on paused resizes. Keep the camera independent of the scene graph.
  const fit = new THREE.Matrix4();
  frame.onBeforeRender = (_renderer, _scene, camera) => {
    const projection = camera.projectionMatrix.elements;
    fit.makeScale(0.5 / projection[0], 0.5 / projection[5], 0.5);
    frame.matrixWorld.multiplyMatrices(camera.matrixWorld, fit).multiply(frame.matrix);
  };
  return { frame, meters };
}

export class Cockpit {
  private readonly rig = buildFrame();
  private readonly preference = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  private readonly tilt = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly levels = [-1, -1];
  private readonly color = new THREE.Color();
  private surge = 0;
  private speed = 0;

  constructor(scene: THREE.Scene) {
    scene.add(this.rig.frame);
  }

  get still() { return this.preference?.matches ?? false; }

  show(on: boolean, p: Player) {
    this.rig.frame.visible = on;
    this.tilt.set(0, 0, 0);
    this.surge = 0;
    this.speed = p.vel.dot(p.forward);
  }

  private gauge(index: number, ratio: number, tint: number) {
    const level = Math.round(clamp(ratio, 0, 1) * 12);
    if (this.levels[index] === level) return;
    this.levels[index] = level;
    const { frame, meters } = this.rig;
    for (let i = 0; i < 12; i++) {
      const active = i < level;
      frame.setColorAt(meters[index] + i, this.color.setHex(active ? tint : 0x34465b).multiplyScalar(active ? 2 : 1));
    }
    frame.instanceColor!.needsUpdate = true;
  }

  aim(p: Player, dt: number) {
    const speed = p.vel.dot(p.forward);
    const rate = 1 / Math.max(0.004, dt);
    const tilt = this.tilt;
    if (this.still) {
      tilt.set(0, 0, 0);
      this.surge = 0;
    } else {
      const lead = -rate * 0.000065;
      tilt.x = damp(tilt.x, clamp(p.smy * lead, -0.045, 0.045), 11, dt);
      tilt.y = damp(tilt.y, clamp(p.smx * lead, -0.045, 0.045), 11, dt);
      tilt.z = damp(tilt.z, -p.rollVel * 0.02, 10, dt);
      this.surge = damp(this.surge, clamp((speed - this.speed) * rate / 320, -1, 1), 8, dt);
    }
    this.speed = speed;
    p.camQuat.setFromEuler(tilt).premultiply(p.ship.quaternion);
    p.ctx.camera.position.set(0, 0.62, -1 + this.surge * 0.075).applyQuaternion(p.ship.quaternion).add(p.pos);
  }

  instruments(p: Player) {
    const { frame } = this.rig;
    const shake = p.fx.shakeEuler;
    const k = this.still ? 0 : 0.38;
    frame.position.set(this.tilt.y + k * shake.y, -this.tilt.x - k * shake.x, -this.surge * 0.042);
    frame.rotation.z = -this.tilt.z + k * shake.z;
    this.gauge(0, p.speed / 152, 0x70eaff);
    this.gauge(1, p.energy / p.maxEnergy, 0xffab48);
  }
}
