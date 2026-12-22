import * as THREE from 'three';

// Cross sections run aft to fore: x, center y, center z, half-height, half-beam.
type Frame = [number, number, number, number, number];
const ivory = 0xe2dece, worn = 0xaaa999, steel = 0x48616a, seam = 0x1b353e;
const copper = 0xba6027, lamp = 0xff831f, core = 0xffdd8d;

function yard(sun: THREE.Vector3) {
  const positions: number[] = [];
  const colors: number[] = [];
  const glow: number[] = [], energy: number[] = [];
  const key = sun.clone().normalize();
  const tint = new THREE.Color();
  const outline = [[1, -0.54], [1, 0.54], [0.56, 1], [-0.56, 1], [-1, 0.54], [-1, -0.54], [-0.56, -1], [0.56, -1]];

  function plate(color: number, ...frames: Frame[]) {
    let previous: number[][] = [];
    const profile = frames[0][3] <= 2 ? [[1, -1], [1, 1], [-1, 1], [-1, -1]] : outline;
    frames.forEach(([x, y, z, h, w], k) => {
      const ring = profile.map(([a, b]) => [x, y + a * h, z + b * w]);
      if (k) {
        for (let i = 0; i < ring.length; i++) {
          const j = (i + 1) % ring.length;
          positions.push(...previous[i], ...previous[j], ...ring[j], ...previous[i], ...ring[j], ...ring[i]);
        }
      }
      if (!k || k === frames.length - 1) {
        for (let i = 1; i < ring.length - 1; i++) positions.push(...ring[0], ...ring[k ? i : i + 1], ...ring[k ? i + 1 : i]);
      }
      previous = ring;
    });
    tint.setHex(color).multiplyScalar(color === lamp || color === core ? 4 : 1);
    while (colors.length < positions.length) colors.push(tint.r, tint.g, tint.b);
  }

  function rail(color: number, x: number, y: number, z: number, length: number, h = 1, w = 1) {
    plate(color, [x, y, z, h, w], [x + length, y, z, h, w]);
  }

  // A stretched fan fades to black at the edge. Additive blending keeps
  // the exhaust translucent without sorting four overlapping plumes.
  function plume(x: number, y: number, z: number) {
    function rim(i: number, r: number) {
      const t = Math.PI * i / 10;
      const d = Math.cos(t);
      glow.push(x + d * (d < 0 ? 94 : 46) * r, y + Math.sin(t) * 29 * r, z);
      energy.push(1.4 * (1 - r) ** 4, 0.38 * (1 - r) ** 5, 0.046 * (1 - r) ** 6);
    }
    for (let i = 0; i < 20; i++) {
      rim(i, 0);
      rim(i, 0.5);
      rim(i + 1, 0.5);
      rim(i, 0.5);
      rim(i, 1);
      rim(i + 1, 1);
      rim(i, 0.5);
      rim(i + 1, 1);
      rim(i + 1, 0.5);
    }
  }

  function finish() {
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    mesh.computeVertexNormals();
    const normals = mesh.getAttribute('normal');
    const n = new THREE.Vector3();
    // Bake cool skylight under the hull and leave the hot windows self-lit.
    for (let i = 0; i < normals.count; i++) {
      if (colors[i * 3] > 1) continue;
      const light = Math.max(0, n.fromBufferAttribute(normals, i).dot(key)) ** 1.6;
      colors[i * 3] *= 0.035 + light;
      colors[i * 3 + 1] *= 0.07 + light * 0.86;
      colors[i * 3 + 2] *= 0.14 + light * 0.68;
    }
    mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const group = new THREE.Group();
    group.add(new THREE.Mesh(mesh, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })));
    const halo = new THREE.BufferGeometry();
    halo.setAttribute('position', new THREE.Float32BufferAttribute(glow, 3));
    halo.setAttribute('color', new THREE.Float32BufferAttribute(energy, 3));
    group.add(new THREE.Mesh(halo, new THREE.MeshBasicMaterial({
      vertexColors: true, fog: false, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true,
    })));
    return group;
  }
  return { plate, rail, plume, finish };
}

export function createCarrier(sun = new THREE.Vector3(2900, 1100, 2100)): THREE.Group {
  const { plate, rail, plume, finish } = yard(sun);
  // A deep engine room, an exposed truss and a raised, split survey bow.
  plate(seam, [-413, 4, 0, 42, 62], [-301, 2, 0, 49, 76], [-120, 5, 0, 29, 45],
    [226, 6, 0, 22, 30], [345, 0, 0, 37, 53], [478, 14, 0, 8, 17]);
  plate(steel, [-355, -32, 0, 17, 47], [-230, -43, 0, 18, 32], [272, -18, 0, 7, 18], [427, -25, 0, 5, 15]);
  plate(ivory, [209, 20, 0, 5, 22], [306, 22, 0, 18, 44], [410, 22, 0, 13, 42], [489, 17, 0, 6, 12]);
  plate(steel, [233, 33, 0, 3, 10], [319, 39, 0, 4, 14], [441, 30, 0, 1, 2]);
  for (let i = 0; i < 6; i++) rail(i === 3 ? copper : worn, 301 + i * 12, 43 - i * 0.7, 0, 9, 2, 10);
  plate(worn, [290, -15, 0, 8, 40], [354, -21, 0, 16, 48], [456, -18, 0, 4, 16]);
  rail(steel, 464, 16, 0, 46, 2, 4);
  // Survey mast and offset antenna boom above the bow.
  plate(steel, [143, 33, 7, 4, 6], [171, 44, 7, 8, 5], [184, 31, 7, 4, 5]);
  rail(worn, 169, 53, 7, 2, 13, 1);
  rail(copper, 166, 57, 7, 8, 2, 7);
  rail(core, 169, 66, 7, 2);
  rail(steel, 178, 49, 7, 1, 10);
  plate(steel, [-422, 26, 0, 17, 49], [-370, 28, 0, 27, 61], [-251, 23, 0, 12, 53]);
  for (let i = 0; i < 8; i++) {
    const x = -407 + 18 * i;
    rail(i < 2 ? copper : worn, x, 40, 0, 14, 13 + i % 3, 38);
    rail(seam, x, 50, 0, 12, 7, 11);
  }
  for (let i = 0; i < 7; i++) {
    const x = i * 74 - 270, h = Math.max(0, 3 - i);
    plate(i === 2 ? copper : ivory, [x, 19 + h * 5, 0, 12, 35 + h * 8],
      [x + 55, 19 + h * 5, 0, 14, 36 + h * 8], [x + 72, 18 + h * 4, 0, 11, 29 + h * 8]);
    rail(steel, x + 11, 33 + h * 5, 6, 24, 1, 4 + i % 3);
    rail(worn, x + 4, 32 + h * 5, -8, 43 - i * 3, 2, 6);
    // Abraded paint along the exposed bevels.
    for (let j = 0; j < 3; j++) {
      const d = (i * 17 + j * 9) % 26;
      rail(j ? worn : steel, x + 6 + d, 33 + h * 5, 13 + j * 3, 21 - d / 2, 0.7, 0.9);
    }
  }
  // Off-axis bridge with a stepped observatory above the pressure hull.
  plate(worn, [-287, 48, -22, 3, 5], [-214, 49, -22, 17, 12], [-172, 41, -22, 5, 9]);
  rail(seam, -247, 62, -22, 79, 4, 17);
  plate(ivory, [-246, 65, -22, 3, 14], [-196, 67, -22, 6, 19], [-161, 64, -22, 2, 7]);
  for (let i = 0; i < 8; i++) rail(lamp, -225 + i * 7, 62, -4, 5);
  for (const x of [-237, -227, -211]) rail(steel, x, 65, -22, 2, x === -227 ? 24 : 13, 2);
  rail(lamp, -227, 89, -22, 2);
  rail(worn, -231, 82, -22, 12, 1, 9);
  docks({ plate, rail, plume });
  return finish();
}

// Staggered repair galleries, each cantilevered over a recessed landing strip.
function docks({ plate, rail, plume }: Omit<ReturnType<typeof yard>, 'finish'>) {
  for (const side of [-1, 1]) {
    const y = -9 * side, z = 93 * side, start = -185 - 45 * side;
    plate(steel, [start, y, 36 * side, 22, 42], [start + 78, y, 36 * side, 20, 47], [start + 337, y, 36 * side, 7, 28]);
    plate(worn, [start, y - 12, z, 6, 16], [start + 45, y - 15, z, 9, 37], [start + 410, y - 13, z, 5, 28], [start + 440, y - 9, z, 2, 10]);
    rail(seam, start + 25, y - 5, z, 378, 2, 15);
    for (let i = 0; i < 6; i++) {
      const x = start + 55 * i;
      rail(seam, x + 1, y + 2, z, 6, 9, 24);
      if (i === 2 || i === 5) {
        // Bent cranes and three narrow servicing pads under each open span.
        plate(steel, [x, y + 7, z, 8, 12], [x + 16, y + 36, z, 4, 4], [x + 55, y + 41, z, 2, 3]);
        rail(worn, x + 43, y + 28, z, 2, 11, 1);
        rail(lamp, x + 52, y + 43, z, 3);
        for (let j = 0; j < 3; j++) {
          rail(steel, x + 11 + j * 13, y - 2, z, 10, 2, 20);
          rail(lamp, x + 11 + j * 13, y, z + side * 16, 8);
        }
        continue;
      }
      plate(i === 1 ? worn : ivory, [x, y + 8, z, 12, 29], [x + 40, y + 16, z, 5, 27], [x + 52, y + 16, z, 4, 20]);
      rail(lamp, x + 8, y + 6, z + side * 24, 20);
      rail(steel, x + 5, y + 20, z + side * 9, 25, 1, 2);
      rail(worn, x + 6, y + 22, z - side * 13, 31, 2, 3);
    }
    for (let i = 0; i < 23; i++) rail(i % 4 ? lamp : core, start + 31 + i * 16, y - 6, z + side * 29, 5);
    for (let i = 0; i < 39; i++) {
      const x = 221 + i * 6;
      const zHull = side * Math.min(53, 30 + (x - 226) * 0.2, 53 - (x - 345) * 0.27);
      const deck = 5 + Math.max(0, x - 345) * 0.055;
      if (i % 9 === 3) rail(steel, x, deck, zHull, 4, 7, 3);
      else rail(i % 5 ? lamp : core, x, deck, zHull, 3, 1.1, 1.5);
    }
    for (const x of [312, 324, 375]) {
      plate(x < 370 ? copper : steel, [x, 23, side * 43, 7, 3], [x + 9, 23, side * 43, 7, 3]);
      rail(worn, x + 2, 27, side * 46, 5);
    }
    for (let i = 0; i < 8; i++) {
      const x = 142 + 9 * i;
      rail(steel, x, -18, side * 16, 6, 10, 7);
      rail(lamp, x, -27, side * 22, 4);
    }
    for (let i = 0; i < 7; i++) {
      rail(i < 2 ? copper : steel, -398 + i * 18, 17, side * 65, 12, 22, 9);
      rail(lamp, -390 + i * 18, 27, side * 74, 8);
    }
    for (const j of [0, 1]) {
      const a = 13 - j * 27, b = side * (40 + j * 51), x = -449 + j * 40;
      plate(steel, [x, a, b, 20, 20], [x + 61, a, b, 18, 19], [x + 167, a, b, 28, 33], [x + 245, a, b, 8, 17]);
      for (let k = 0; k < 4; k++) rail(k === 3 ? copper : seam, x + 11 + k * 14, a, b, 6, 22, 22);
      plate(ivory, [x + 75, a + 6, b, 19, 24], [x + 139, a + 11, b, 24, 30], [x + 230, a + 1, b, 9, 23]);
      rail(core, x - 13, a, b, 12, 11, 11);
      plume(x - 12, a, b);
    }
  }
}
