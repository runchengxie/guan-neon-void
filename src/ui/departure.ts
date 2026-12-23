import * as THREE from 'three';
import type { RuntimeContext } from '../types/runtime.js';
import { createCarrier } from '../world/carrier.js';

// A single batch of runway lights and open launch arms. The gantry slides
// behind the pilot during the existing countdown and never runs in combat.
function gantry(map: THREE.Texture | null) {
  const unit = new THREE.BoxGeometry();
  const normal = unit.getAttribute('normal');
  const shades = new Float32Array(normal.count * 3);
  for (let i = 0; i < normal.count; i++) {
    const key = Math.max(0, 0.54 * normal.getX(i) + 0.8 * normal.getY(i) + 0.47 * normal.getZ(i));
    shades.set([0.14 + key, 0.21 + key, 0.31 + key], i * 3);
  }
  unit.setAttribute('color', new THREE.BufferAttribute(shades, 3));
  // Each side has two rails, eight pairs of plates and four seven-part arms.
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, map });
  // Project in local units so that a rail and a short arm share a panel scale.
  if (map) material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vec3 span = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), instanceMatrix[2].z);
      vec2 face = abs(normal.x) > .5 ? span.zy : abs(normal.y) > .5 ? span.xz : span.xy;
      vMapUv = (uv * face + instanceMatrix[3].xz) * .29;
    `);
  };
  const mesh = new THREE.InstancedMesh(unit, material, 2 * (2 + 16 + 28));
  const pose = new THREE.Object3D();
  const paint = new THREE.Color();
  mesh.count = 0;
  function plate(x: number, y: number, z: number, width: number, height: number, length: number,
      color: number, angle = 0, power = 1) {
    pose.position.set(x, y, z);
    pose.rotation.z = angle;
    pose.scale.set(width, height, length);
    pose.updateMatrix();
    mesh.setMatrixAt(mesh.count, pose.matrix);
    mesh.setColorAt(mesh.count++, paint.setHex(color).multiplyScalar(power));
  }
  for (const s of [-1, 1]) {
    plate(s * 9, -4.8, -14, 6, 2, 52, 0x2e4259);
    plate(s * 6.25, -3.8, -14, 0.4, 0.28, 52, 0x5aa8dc);
    for (let i = 0; i < 8; i++) {
      const z = 9 - 6.5 * i;
      plate(s * 9.8, -3.7, z, 4.7, 0.45, 6.3, 0x6d7f88);
      plate(s * 7.2, -3.4, z, 0.18, 0.08, 4, 0xffae45, 0, 4);
      if (!(i % 2)) continue;
      plate(s * 10.2, -1, z, 2, 7, 3.8, 0x293747, -s * 0.43);
      plate(s * 10.1, -0.2, z, 0.38, 4.7, 4, 0x637688, -s * 0.43);
      plate(s * 11, 2.4, z, 2.6, 1.4, 4.6, 0xa7b5b9);
      plate(s * 10.2, 2.4, z + 2.31, 0.84, 0.18, 0.06, 0xffb350, 0, 6);
      plate(s * 11.2, 4.6, z, 1.2, 3.4, 1.7, 0x445365);
      plate(s * 10, 7.1, z, 1.3, 4.3, 1.7, 0x82929e, s * 0.91);
      plate(s * 9.8, 6.4, z + 0.9, 0.18, 2.9, 0.08, 0x72e9ff, s * 0.91, 3);
    }
  }
  return mesh;
}

export function orbitalDetail({ theme, quality }: RuntimeContext['settings'], software = false): boolean {
  return !software && theme === 'dark' && quality !== 'low';
}

export function buildPort(scene: THREE.Scene, plate: THREE.Texture | null = null) {
  const carrier = createCarrier();
  carrier.scale.setScalar(1.42);
  const deck = gantry(plate);
  deck.visible = false;
  scene.add(carrier, deck);
  const supportOrigin = new THREE.Vector3();
  let medic: THREE.Mesh | undefined;
  let elapsed = 0;
  let departing = false;

  function positionBattery() {
    // The forward starboard gun stays in orbit even when scenery is disabled.
    const angle = -0.18 + 0.32 * Math.sin(elapsed * 0.075);
    carrier.position.set(1900 * Math.sin(angle), 895, -1900 * Math.cos(angle));
    carrier.rotation.set(0.19, -angle - 0.32, 0.09, 'YXZ');
    carrier.localToWorld(supportOrigin.set(326, 27, 53));
  }

  function reset() {
    elapsed = 0;
    departing = true;
    deck.visible = false;
    positionBattery();
  }
  function update(ctx: RuntimeContext, dt: number, enabled: boolean) {
    const { game, enemies, player } = ctx;
    carrier.visible = enabled;
    if (player.support?.rescuing && game.state === 'playing' && !player.dead) {
      if (!medic) {
        medic = new THREE.Mesh(new THREE.OctahedronGeometry(1.2), new THREE.MeshBasicMaterial({ color: 0x57ffd1 }));
        scene.add(medic);
      }
      medic.visible = true;
      medic.position.copy(player.support.drone);
      medic.rotation.y += dt * 4;
    } else if (medic) medic.visible = false;
    // Once the pilot breaks away, never reinsert the rails during this run.
    if (departing && game.state === 'playing') {
      departing = enemies.state === 'intermission' && enemies.stateT > 1 && !game.autoTest
        && !player.dashKick && Math.abs(player.pos.x) < 2 && Math.abs(player.pos.y) < 2;
    }
    deck.visible = enabled && departing && (game.state === 'playing' || game.state === 'paused');
    if (deck.visible) deck.position.z = 30 * (2.2 - enemies.stateT);
    if (game.state === 'menu') {
      carrier.position.set(-160, -250, -1870);
      carrier.rotation.set(0.05, -0.48, 0.12, 'YXZ');
    } else {
      if (game.state === 'playing') elapsed += dt;
      positionBattery();
    }
  }
  return { update, reset, supportOrigin };
}
