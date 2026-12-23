import * as THREE from 'three';
import { FleetBackdrop } from './backdrop.js';
import { type FleetState, roles, type Unit } from './contract.js';
import { carrierHull, fighterHull, flagshipHull, fleetAlloy, fleetColors } from './hulls.js';
import { Ordnance } from './ordnance.js';

const cyan = 0x35daff;
const warm = 0xffb24b;
const red = 0xff3949;
const heading = 1.08;

export class FleetView {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-100, 100, 100, -100, 0.1, 300);
  private readonly sky = new FleetBackdrop(this.scene);
  private readonly alloy = fleetAlloy();
  private readonly carrier = new THREE.Mesh(carrierHull(), this.alloy);
  private readonly planes = new Map<string, THREE.InstancedMesh>();
  private readonly bosses: THREE.Mesh[] = [];
  private readonly fx = new Ordnance(this.scene);
  private readonly pose = new THREE.Object3D();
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

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.camera.position.z = 160;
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

  private resize() {
    const { width, height } = this.renderer.domElement;
    if (!width || !height || (width === this.width && height === this.height)) return;
    const scale = 100 / Math.min(width, height);
    const cam = this.camera;
    cam.left = -width * scale;
    cam.right = -cam.left;
    cam.top = height * scale;
    cam.bottom = -cam.top;
    cam.updateProjectionMatrix();
    this.sky.refresh(this.renderer, width, height);
    this.width = width;
    this.height = height;
  }

  private fleetUnit(unit: Unit, hostile: boolean, state: FleetState) {
    const { x, y, angle, boss } = unit;
    const kind = hostile && unit.kind === 'bomber' ? 'bomberHostile' : unit.kind;
    const bank = Math.sin(state.time * 2.2 + unit.id) * 0.28;
    if (boss) {
      const ship = this.bosses[boss - 1];
      ship.visible = true;
      ship.position.set(x, -y, 4);
      ship.rotation.set(bank, 0, -angle);
    } else {
      const group = this.planes.get(kind);
      if (!group || group.count >= group.instanceMatrix.count) return;
      this.pose.position.set(x, -y, hostile ? 5 : 7);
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
    const c = Math.cos(heading),
      s = Math.sin(heading);
    for (let i = -1; i <= 1; i++) {
      const d = 4.7 * i;
      fx.draw(-16 * c - d * s, 16 * s - d * c, 13 + Math.sin(time * 14 + i), 4, -heading, cyan, 0, 0.93);
      fx.glow(-13.5 * c - d * s, 13.5 * s - d * c, 4.2, cyan, 0.64);
    }
    const pulse = 0.55 + 0.39 * Math.sin(time * 5);
    fx.glow(13 * c, -13 * s, 4.8, warm, pulse);
    if (state.cooldown.repair > 29) fx.pulse(0, 0, 45 * (30 - state.cooldown.repair), 0x32ff91, state.cooldown.repair - 29);
    if (state.cooldown.recall > 23) fx.pulse(0, 0, 66 * (state.cooldown.recall - 23), warm, 0.58);
  }

  render(state: FleetState, dt: number) {
    this.resize();
    this.fx.begin();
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
