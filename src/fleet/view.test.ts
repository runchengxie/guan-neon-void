import * as THREE from 'three';
import { expect, it } from 'vitest';
import { FleetSim } from './sim.js';
import { FleetView } from './view.js';

it('keeps the carrier centered and restores perspective and height-aware picking after tactical view', () => {
  let camera!: THREE.PerspectiveCamera;
  const renderer = {
    domElement: Object.assign(new EventTarget(), { width: 960, height: 540 }),
    getRenderTarget: () => null, setRenderTarget() {},
    render(_scene: THREE.Scene, cam: THREE.PerspectiveCamera) { camera = cam; },
  };
  const view = new FleetView(renderer as unknown as THREE.WebGLRenderer);
  const sim = new FleetSim();
  sim.keys.add('KeyW');
  sim.step(1 / 60);
  expect(sim.velocity.y).toBeLessThan(0);
  const enemy = { x: 10, y: -15, z: 16, id: 90, hp: 20, maxHp: 20, angle: 0,
    kind: 'scout' as const, timer: 0, age: 0, cycle: 0 };
  sim.enemies.push(enemy);
  view.orbit(0.5, -10);
  view.render(sim, 0);
  const position = camera.position.clone();
  expect(position.y).toBeGreaterThan(0);
  expect(position.z).toBeGreaterThan(0);
  for (const overhead of [false, true, false]) {
    view.overhead = overhead;
    view.render(sim, 0);
    const center = new THREE.Vector3().project(camera);
    expect(center.x).toBeCloseTo(0);
    expect(center.y).toBeCloseTo(0);
    const cursor = new THREE.Vector3(enemy.x, -enemy.y, enemy.z).project(camera);
    expect(view.aim(cursor.x, cursor.y, sim)).toBe(enemy);
    expect('id' in view.aim(0, 0, sim)).toBe(false);
  }
  expect(camera.position).toEqual(position);
  // A portrait tactical camera is farther away than the gun's horizontal
  // range. A nearby deck click should still unproject to its actual point.
  renderer.domElement.width = 375;
  renderer.domElement.height = 667;
  view.overhead = true;
  view.render(sim, 0);
  const click = new THREE.Vector3(-60, 25, 0).project(camera);
  const deck = view.aim(click.x, click.y, sim);
  expect(deck.x).toBeCloseTo(-60);
  expect(deck.y).toBeCloseTo(-25);
  view.dispose();
});

it('bakes once per sector and refreshes on quality, size and context changes', () => {
  const canvas = Object.assign(new EventTarget(), { width: 960, height: 540 });
  const bakes: [number, boolean][] = [];
  const renderer = {
    domElement: canvas,
    getRenderTarget: () => null, setRenderTarget() {},
    render(scene: THREE.Scene, camera: THREE.Camera) {
      if (camera instanceof THREE.PerspectiveCamera) return;
      const plate = scene.children[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
      const { sector, volume } = plate.material.uniforms;
      bakes.push([sector.value, volume.value]);
    },
  };
  let ultra = true;
  const view = new FleetView(renderer as unknown as THREE.WebGLRenderer, () => ultra);
  const sim = new FleetSim();
  for (const wave of [1, 2, 5, 6, 10]) {
    sim.wave = wave;
    view.render(sim, 0);
  }
  ultra = false;
  view.render(sim, 0);
  canvas.width = 720;
  view.render(sim, 0);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  view.render(sim, 0);
  view.render(sim, 0);
  expect(bakes).toEqual([[0, true], [1, true], [1, false], [1, false], [1, false]]);
  view.dispose();
});
