import * as THREE from 'three';
import { FleetBackdrop } from './backdrop.js';
import { type FleetState, roles, type Unit } from './contract.js';
import { carrierHull, fighterHull, flagshipHull, fleetAlloy, fleetColors } from './hulls.js';
import { Ordnance } from './ordnance.js';

const cyan = 0x35daff;
const warm = 0xffb24b;
const red = 0xff3949;
const heading = Math.PI / 2;

export class FleetView {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(61, 1, 1, 650);
  private readonly cursor = new THREE.Vector3();
  overhead = false;
  yaw = 0;
  pitch = 0.6;

  orbit(dx: number, dy: number) {
    this.yaw = (this.yaw + dx * 2 * Math.PI) % (2 * Math.PI);
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 2, 0.19, 1.42);
  }
  private readonly sky = new FleetBackdrop(this.scene);
  private readonly alloy = fleetAlloy();
  private readonly carrier = new THREE.Mesh(carrierHull(), this.alloy);
  private readonly planes = new Map<string, THREE.InstancedMesh>();
  private readonly bosses: THREE.Mesh[] = [];
  private readonly fx = new Ordnance(this.scene);
  private readonly pose = new THREE.Object3D();
  private sector = -1;
  private volume = false;
  private width = 0;
  private height = 0;
  private lastShield = 0;
  private lastHull = 0;
  private flash = 0;
  private lastTime = -1;
  private readonly invalidate = () => {
    this.width = 0;
  };

  private readonly renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer, private ultra = () => false) {
    this.renderer = renderer;

    this.carrier.rotation.order = 'ZXY';
    this.carrier.rotation.z = heading;
    this.carrier.rotation.x = -0.28;
    this.scene.add(this.carrier);
    this.pose.rotation.order = 'ZXY';
    for (const role of roles) this.addWing(role, false);
    for (const kind of ['scout', 'gunship', 'bomberHostile', 'ram']) this.addWing(kind, true);
    for (let index = 1; index <= 6; index++) {
      const ship = new THREE.Mesh(flagshipHull(index), this.alloy);
      ship.rotation.order = 'ZXY';
      ship.visible = false;
      this.scene.add(ship);
      this.bosses.push(ship);
    }
    renderer.domElement.addEventListener('webglcontextrestored', this.invalidate);
  }

  private addWing(kind: string, hostile: boolean) {
    const geo = fighterHull(kind, hostile);
    const group = new THREE.InstancedMesh(geo, this.alloy, hostile ? 24 : 16);
    group.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.frustumCulled = false;
    this.planes.set(kind, group);
    this.scene.add(group);
  }

  private resize(wave: number) {
    const { width, height } = this.renderer.domElement;
    if (!width || !height) return;
    const sector = Math.floor((wave - 1) / 5);
    const volume = this.ultra();
    if (width === this.width && height === this.height && sector === this.sector && volume === this.volume) return;
    const cam = this.camera;
    cam.aspect = width / height;
    cam.updateProjectionMatrix();
    this.sky.refresh(this.renderer, width, height, sector, volume);
    this.sector = sector;
    this.volume = volume;
    this.width = width;
    this.height = height;
  }

  // Snap in screen space, then intersect empty clicks with the carrier's flight plane.
  aim(x: number, y: number, state: FleetState) {
    const cam = this.camera;
    const p = this.cursor;
    let nearest = 0.085;
    let target: Unit | undefined;
    for (const e of state.enemies) {
      p.set(e.x, -e.y, e.z).project(cam);
      const d = Math.hypot((p.x - x) * cam.aspect, p.y - y);
      if (e.hp > 0 && p.z > -1 && p.z < 1 && d < nearest) {
        nearest = d;
        target = e;
      }
    }
    if (target) return target;
    p.set(x, y, 0).unproject(cam).sub(cam.position);
    // At shallow elevation, rays above the horizon miss the deck plane.
    p.multiplyScalar(-cam.position.z / Math.min(p.z, -0.01)).add(cam.position);
    p.z = 0;
    p.clampLength(0, 220);
    return { x: p.x, y: -p.y, z: 0 };
  }

  private follow(state: FleetState) {
    const v = state.velocity;
    const cam = this.camera;
    const zoom = 1 / Math.min(1, cam.aspect ** 0.55);
    if (this.overhead) {
      cam.up.set(0, 1, 0);
      cam.position.set(0, 0, 180 * zoom);
    } else {
      const radius = 102 * zoom, plane = radius * Math.cos(this.pitch);
      cam.up.set(0, 0, 1);
      cam.position.set(plane * Math.sin(this.yaw), -plane * Math.cos(this.yaw), radius * Math.sin(this.pitch));
    }
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    this.carrier.rotation.set(-v.x * 0.018, -v.z * 0.02, heading);
    const pos = state.position;
    // Nearby specks make drift and altitude visible against the distant sky.
    const wrap = (x: number) => x - 320 * Math.round(x / 320);
    for (let i = 1; i < 85; i++) {
      this.fx.level = 30 * Math.sin(i * 13) - pos.z;
      this.fx.level -= 80 * Math.round(this.fx.level / 80);
      this.fx.glow(wrap(200 * Math.sin(i) - pos.x), wrap(160 * Math.cos(i * 5) - pos.y), 1.3, cyan, 0.65);
    }
    this.fx.level = 0;
  }

  private fleetUnit(unit: Unit, hostile: boolean, state: FleetState) {
    const { x, y, angle, boss } = unit;
    this.fx.level = unit.z;
    const kind = hostile && unit.kind === 'bomber' ? 'bomberHostile' : unit.kind;
    const bank = Math.sin(state.time * 2.2 + unit.id) * 0.28;
    if (boss) {
      const ship = this.bosses[boss - 1];
      ship.visible = true;
      ship.position.set(x, -y, unit.z);
      ship.rotation.set(bank, 0, -angle);
    } else {
      const group = this.planes.get(kind);
      if (!group || group.count >= group.instanceMatrix.count) return;
      this.pose.position.set(x, -y, unit.z);
      this.pose.rotation.set(bank, 0, -angle);
      this.pose.updateMatrix();
      group.setMatrixAt(group.count++, this.pose.matrix);
    }
    const color = hostile ? red : fleetColors[kind];
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const tail = boss ? 8 : 3.25;
    const length = boss ? 14 : 7;
    this.fx.draw(x - c * tail, y - s * tail, length, boss ? 5 : 2.25, angle, color, 0, 0.82);
    if (boss) {
      this.fx.glow(x, y, 8, red, 0.84);
      const health = THREE.MathUtils.clamp(unit.hp / unit.maxHp, 0, 1);
      this.fx.draw(x, y + 10, 17, 0.85, 0, red, 6, 0.28);
      this.fx.draw(x - (1 - health) * 8.5, y + 10, 17 * health, 0.85, 0, red, 6, 1);
    }
    if (unit.returning) this.fx.pulse(x, y, 9, 0x31ff9f, 0.55);
    if (hostile && unit.id === state.target) {
      const size = boss ? 24 : 13;
      this.fx.draw(x, y, size, size, state.time * 0.9, warm, 4, 1);
    }
  }

  private deck(state: FleetState, dt: number) {
    const fx = this.fx;
    const time = state.time;
    const shield = THREE.MathUtils.clamp(state.shield / state.maxShield, 0, 1);
    if (time < this.lastTime) this.flash = 0;
    else if (state.shield < this.lastShield || state.hull < this.lastHull) this.flash = 1;
    this.flash = Math.max(0, this.flash - dt * 3.6);
    this.lastTime = time;
    this.lastHull = state.hull;
    this.lastShield = state.shield;

    fx.draw(0, 0, 208, 208, 0, cyan, 3, 0.23);
    fx.draw(0, 0, 117, 117, 0, cyan, 3, 0.11);
    fx.pulse(0, 0, 37, cyan, 0.48 * shield);
    fx.pulse(0, 0, 37 + 9 * (1 - this.flash), shield > 0 ? cyan : red, this.flash);
    const heading = this.carrier.rotation.z;
    const c = Math.cos(heading),
      s = Math.sin(heading);
    for (let i = -1; i <= 1; i++) {
      const d = 4.7 * i;
      fx.draw(-16 * c - d * s, 16 * s - d * c, 13 - state.velocity.y * 0.45 + Math.sin(time * 14 + i), 4, -heading, cyan, 0, 0.93);
      fx.glow(-13.5 * c - d * s, 13.5 * s - d * c, 4.2, cyan, 0.64);
    }
    const pulse = 0.55 + 0.39 * Math.sin(time * 5);
    fx.glow(13 * c, -13 * s, 4.8, warm, pulse);
    if (state.cooldown.repair > 29) fx.pulse(0, 0, 45 * (30 - state.cooldown.repair), 0x32ff91, state.cooldown.repair - 29);
    if (state.cooldown.recall > 23) fx.pulse(0, 0, 66 * (state.cooldown.recall - 23), warm, 0.58);
  }

  render(state: FleetState, dt: number) {
    this.resize(state.wave);
    this.fx.begin();
    this.follow(state);
    this.deck(state, dt);
    for (const group of this.planes.values()) group.count = 0;
    for (const boss of this.bosses) boss.visible = false;
    for (const unit of state.allies) this.fleetUnit(unit, false, state);
    for (const unit of state.enemies) this.fleetUnit(unit, true, state);
    for (const group of this.planes.values()) {
      group.visible = group.count > 0;
      if (group.visible) group.instanceMatrix.needsUpdate = true;
    }
    for (const shot of state.shots) this.fx.shot(shot);
    this.fx.end();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.invalidate);
    this.sky.dispose();
    this.fx.dispose();
    for (const group of this.planes.values()) {
      group.geometry.dispose();
      group.dispose();
    }
    for (const ship of this.bosses) ship.geometry.dispose();
    this.carrier.geometry.dispose();
    this.alloy.dispose();
    this.scene.clear();
  }
}
