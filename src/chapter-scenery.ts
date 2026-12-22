import * as THREE from 'three';

const TAU = 2 * Math.PI;
type Shape = 'ice' | 'prism' | 'bell' | 'rim' | 'plate' | 'beam';
type Triple = [number, number, number];

function geometryFor(shape: Shape) {
  switch (shape) {
    case 'ice': return new THREE.IcosahedronGeometry(1);
    case 'prism': return new THREE.OctahedronGeometry(1);
    case 'bell': return new THREE.SphereGeometry(1, 16, 5, 0, TAU, 0, Math.PI / 2);
    case 'rim': return new THREE.TorusGeometry(1, 0.055, 5, 28);
    case 'plate': return new THREE.CylinderGeometry(0.86, 1, 2, 6).rotateX(Math.PI / 2);
    case 'beam': return new THREE.BoxGeometry(2, 2, 2);
  }
}

// Bake the cool underside and key light into each shared faceted mesh.
// No scene lights, transparent sorting or per-frame updates are needed.
function shade(geometry: THREE.BufferGeometry) {
  const normal = geometry.getAttribute('normal');
  const colors = new Float32Array(3 * normal.count);
  for (let i = 0; i < normal.count; i++) {
    const light = 0.065 + 0.56 * Math.max(0, -0.48 * normal.getX(i) + 0.7 * normal.getY(i) + 0.53 * normal.getZ(i));
    colors[3 * i] = light;
    colors[3 * i + 1] = light + 0.012;
    colors[3 * i + 2] = light + 0.045;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function sceneryBuilder() {
  const batches = new Map<Shape, { matrix: THREE.Matrix4; color: number }[]>();
  const local = new THREE.Object3D();
  const pivot = new THREE.Matrix4();

  // Local +Z points inward. The pilot starts facing -Z, at angle zero.
  function place(shape: Shape, color: number, angle: number, radius: number, offset: Triple, scale: Triple, rotation: Triple = [0, 0, 0]) {
    local.position.set(offset[0], offset[1], offset[2] - radius);
    local.scale.set(...scale);
    local.rotation.set(...rotation);
    local.updateMatrix();
    const matrix = pivot.makeRotationY(angle).clone().multiply(local.matrix);
    if (!batches.has(shape)) batches.set(shape, []);
    batches.get(shape)!.push({ matrix, color });
  }

  function build() {
    const group = new THREE.Group();
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false });
    for (const [shape, pieces] of batches) {
      const mesh = new THREE.InstancedMesh(shade(geometryFor(shape)), material, pieces.length);
      mesh.name = shape;
      pieces.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, new THREE.Color(color).multiplyScalar(0.57));
      });
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    return group;
  }
  return { place, build };
}

type Place = ReturnType<typeof sceneryBuilder>['place'];

function iceReef(place: Place) {
  // A fractured, inclined belt. The two edges rise into opposing reef gates.
  for (let i = 0; i < 144; i++) {
    const a = TAU * i / 144;
    const y = -420 + 320 * Math.sin(2 * a) + 110 * Math.sin(23 * a);
    const size = 48 + 76 * Math.cos(17 * a) ** 2;
    const r = 1730 + 220 * (1 + Math.sin(41 * a));
    place('ice', [0x4badc2, 0x4189b7, 0x8de7ea][i % 3], a, r, [0, y, 0], [size, size * 0.78, size], [a, i, a]);
    place('ice', 0xaffaff, a, r, [70, y + 150, -100], [25, 39, 32], [i, a, i]);
  }
  for (let i = 0; i < 6; i++) {
    const a = TAU * i / 6;
    for (const side of [-1, 1]) {
      for (let j = 0; j < 6; j++) {
        const t = j * 0.24;
        const x = side * (240 + 450 * Math.sin(t));
        const y = -470 + 830 * Math.cos(t);
        place('ice', j % 2 ? 0x4e9bc8 : 0x6bd2dc, a, 1790, [x, y, 0], [138, 158, 104], [t, i, side * t]);
        place('prism', 0x95f8ff, a, 1790, [x, y, 98], [36, 87, 28], [0, 0, side * t]);
      }
    }
  }
}

function crystalFlocks(place: Place) {
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) * TAU / 12;
    const sign = i % 2 ? -1 : 1;
    const r = 1800 + 180 * Math.sin(i * 5);
    const y = sign * 670;
    place('ice', 0x9c4862, a, r, [0, y, 0], [290, 151, 120], [0, 0, 0.23]);
    for (let j = -3; j <= 3; j++) {
      const height = 140 + (3 - Math.abs(j)) * 69 + 55 * Math.cos(i + j * 4);
      const tilt = sign * (j * 0.23 - 0.18);
      const x = j * 67 + sign * height * Math.sin(tilt);
      const z = 62 * Math.sin(j * 4);
      place('prism', j % 2 ? 0xf69052 : 0xffcc79, a, r, [x, y - sign * height, z], [80, height * 1.16, 69], [0, 0, tilt]);
      place('prism', 0xffefc4, a, r, [x, y - sign * height, z + 65], [9, height * 0.65, 8], [0, 0, tilt]);
    }
  }
}

function jellyGarden(place: Place) {
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) * TAU / 12;
    const r = 1900 + 125 * Math.sin(5 * i);
    const y = 300 + 260 * Math.sin(i * 4);
    const size = i % 3 === 1 ? 134 : 242;
    place('bell', 0xe380eb, a, r, [0, y, 0], [size, size * 0.68, size]);
    place('rim', 0xffccfa, a, r, [0, y, 0], [size, size, size], [Math.PI / 2, 0, 0]);
    place('bell', 0x95edff, a, r, [0, y - 22, 0], [size * 0.48, 77, size * 0.48], [Math.PI, 0, 0]);
    for (let j = -3; j <= 3; j++) {
      for (let k = 0; k < 5 - Math.abs(j % 2); k++) {
        const phase = k * 0.82 + j * 0.5;
        const x = j * size * 0.22 + 53 * Math.sin(phase);
        place('beam', j % 2 ? 0xb486d8 : 0xffacd9, a, r, [x, y - 59 - k * 108, 53 * Math.cos(j)], [9, 63, 9], [0, 0, 0.38 * Math.cos(phase)]);
      }
    }
  }
}

function silverHelix(place: Place) {
  for (let i = 0; i < 144; i++) {
    const a = TAU * i / 144;
    const y = 340 * Math.cos(a * 7);
    const z = 270 * Math.sin(a * 7);
    for (const side of [1, -1]) {
      const r = 1870 - side * z;
      const slope = Math.atan2(2380 * Math.sin(7 * a) * side, r);
      place('prism', side > 0 ? 0x9efaff : 0x869aff, a, r, [0, y * side, 0], [98, 57, 62], [0, 0, slope]);
    }
    if (i % 3 === 1) {
      place('beam', 0x4f98b9, a, 1870, [0, 0, 0], [13, Math.hypot(y, z), 13], [Math.atan2(z, y), 0, 0]);
    }
  }
}

function mirrorBanks(place: Place) {
  for (let i = 0; i < 10; i++) {
    const a = (i + 0.5) * TAU / 10;
    const y = i % 2 ? 295 : -295;
    for (let j = 0; j < 7; j++) {
      const t = j * TAU / 6;
      const x = j ? 277 * Math.cos(t) : 0;
      const h = y + (j ? 277 * Math.sin(t) : 0);
      const r = 1790 + (j ? 120 : 0);
      const turn: Triple = [0.18, 0.25 * Math.sin(i), 0];
      place('plate', 0xca93ff, a, r, [x, h, 0], [158, 158, 44], turn);
      place('plate', j ? 0x584092 : 0xce5fb4, a, r, [x, h, 38], [132, 132, 12], turn);
      place('prism', 0xafe9ff, a, r, [x, h, 58], [36, 86, 40], turn);
    }
  }
}

function furnace(place: Place) {
  for (let i = 0; i < 7; i++) {
    const a = i * TAU / 7;
    const y = i % 2 ? 215 : -225;
    for (let j = 0; j < 3; j++) {
      const size = 385 + j * 98;
      place('rim', j === 1 ? 0xff5214 : 0xffbd47, a, 1900, [0, y, j * 90], [size, size, size]);
    }
    for (let j = 0; j < 24; j++) {
      const t = j * TAU / 24;
      const x = 492 * Math.cos(t);
      const h = y + 492 * Math.sin(t);
      place('beam', 0xa34634, a, 1900, [x, h, 26], [122, 47, 108], [0, 0, t]);
      place('beam', 0xff7c2a, a, 1900, [x, h, 142], [94, 16, 12], [0, 0, t]);
    }
  }
}

const chapters = [iceReef, crystalFlocks, jellyGarden, silverHelix, mirrorBanks, furnace];

export function createChapterScenery(chapter: number): THREE.Group {
  const builder = sceneryBuilder();
  const populate = chapters[chapter] ?? iceReef;
  populate(builder.place);
  const group = builder.build();
  group.name = `chapter-scenery-${chapter}`;
  return group;
}
