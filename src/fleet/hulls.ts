import * as THREE from 'three';

// Flat facets share a single material. A negative red channel marks lit glass
// and running lights in the vertex stream, independent of the key light.
type XY = [number, number];
const steel = 0x647e9b;
const ivory = 0xe0e5ea;
const shadow = 0x1b2a41;
const gold = 0xf39939;
const ice = 0x55edff;
const crimson = 0xe53941;

class Yard {
  private xyz: number[] = [];
  private rgb: number[] = [];

  // Convex outline, inset top face and a bevel at the armor seam.
  plate(points: XY[], z: number, h: number, paint: number, inset = 0.82, light = false) {
    const c = new THREE.Color(paint);
    const center = points.reduce((v, p) => [v[0] + p[0], v[1] + p[1]], [0, 0] as XY);
    const top = points.map(
      ([x, y]): XY => [
        x * inset + (center[0] * (1 - inset)) / points.length,
        y * inset + (center[1] * (1 - inset)) / points.length,
      ],
    );
    const put = (p: XY, depth: number) => {
      this.xyz.push(p[0], p[1], depth);
      this.rgb.push(light ? -1 - c.r : c.r, c.g, c.b);
    };
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      if (i > 0 && j) {
        put(top[0], z + h);
        put(top[i], z + h);
        put(top[j], z + h);
      }
      if (!h) continue;
      put(points[i], z);
      put(points[j], z);
      put(top[j], z + h);
      put(points[i], z);
      put(top[j], z + h);
      put(top[i], z + h);
    }
  }

  block(x: number, y: number, z: number, w: number, d: number, h: number, color: number, lit = false) {
    const a = w / 2,
      b = d / 2;
    this.plate(
      [
        [x - a, y - b],
        [x + a, y - b],
        [x + a, y + b],
        [x - a, y + b],
      ],
      z,
      h,
      color,
      0.85,
      lit,
    );
  }

  pod(x: number, y: number, z: number, r: number, h: number, color: number, lit = false) {
    const outline = Array.from(
      { length: 10 },
      (_, i): XY => [x + r * Math.cos((i * Math.PI) / 5), y + r * Math.sin((i * Math.PI) / 5)],
    );
    this.plate(outline, z, h, color, 0.84, lit);
  }

  sides(points: XY[], z: number, h: number, paint: number) {
    this.plate(points, z, h, paint);
    this.plate(points.map(([x, y]): XY => [x, -y]).reverse(), z, h, paint);
  }

  finish() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3));
    geo.setAttribute('tint', new THREE.Float32BufferAttribute(this.rgb, 3));
    geo.computeVertexNormals();
    return geo;
  }
}

export function fleetAlloy() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 tint;
      varying vec3 vPaint;
      void main() {
        mat4 local = mat4(1.);
        #ifdef USE_INSTANCING
          local = instanceMatrix;
        #endif
        vec3 n = normalize(mat3(modelMatrix * local) * normal);
        if (n.z < 0.) n = -n;
        vec3 sun = normalize(vec3(-.75,.6,.63));
        vec3 eye = normalize(vec3(0.,-.4,1.));
        float lit = max(dot(n,sun),0.);
        float edge = pow(1.-abs(dot(n,eye)),3.);
        float spec = pow(max(dot(n,normalize(sun+eye)),0.),32.);
        vPaint = tint * (vec3(.22,.31,.49) + vec3(1.6,1.31,1.1)*lit)
          + vec3(.23,.53,.88)*edge + spec * .86;
        if(tint.r < 0.) vPaint = vec3(-1.-tint.r,tint.gb)*2.8;
        gl_Position = projectionMatrix * modelViewMatrix * local * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 vPaint;
      void main(){
        gl_FragColor = vec4(vPaint,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function carrierHull() {
  const yard = new Yard();
  yard.plate(
    [
      [-13, -4],
      [6, -4.8],
      [15, -2],
      [15, 2],
      [6, 4.8],
      [-13, 4],
    ],
    -2,
    2,
    shadow,
  );
  yard.sides(
    [
      [-11, 2],
      [9, 2],
      [6, 6],
      [-6, 7.6],
      [-12, 6],
    ],
    -1,
    1.35,
    steel,
  );
  yard.block(0, 0, 0, 26, 5.8, 0.6, steel);
  yard.block(0, 0, 0.6, 25, 4.2, 0.05, shadow);
  // Twin catapults, threshold markings and segmented armor belts.
  for (const s of [-1, 1]) {
    yard.block(0, s * 1.84, 0.68, 24, 0.14, 0, ice, true);
    yard.block(0, s * 0.52, 0.69, 23, 0.08, 0, gold, true);
    for (let i = 0; i < 10; i++) {
      yard.block(-11 + 2.42 * i, s * 1.23, 0.7, 0.74, 0.12, 0, ivory, true);
      yard.block(-11 + 2.42 * i, s * 2.96, 0.42, 2.25, 0.66, 0.46, ivory);
    }
    for (let i = 0; i < 4; i++) {
      const y = s * (5.25 - i * 0.34);
      const x = -8.4 + i * 4.45;
      yard.block(x, y, 0.35, 4.3, 2.75, 1.1, i % 2 ? ivory : steel);
      yard.block(x - 0.4, y, 1.46, 2.38, 1.3, 0.12, shadow);
      for (let j = -1; j <= 1; j++) yard.block(x - 0.4 + j * 0.66, y, 1.59, 0.32, 1, 0, steel);
      yard.block(x + 1.34, y, 1.46, 0.35, 1.88, 0, i === 3 ? ice : gold, true);
    }
    yard.block(-11.9, s * 4.8, 0.26, 3.4, 2.84, 1.1, shadow);
    yard.block(-13.46, s * 4.8, 0.4, 0.6, 2.1, 0.52, ice, true);
    yard.block(9.7, s * 3.7, 0.34, 5.4, 2.19, 0.74, ivory);
    yard.pod(9, s * 3.6, 1.1, 1.05, 0.52, shadow);
    yard.pod(9, s * 3.6, 1.63, 0.7, 0.36, steel);
    for (const dy of [-0.31, 0.31]) yard.block(11, s * 3.6 + dy, 1.64, 3.4, 0.29, 0.23, gold);
    for (let i = 0; i < 4; i++) yard.block(-11 + i * 0.6, s * 0.94, 0.72, 0.28, 1.28, 0, ivory);
  }
  // Offset bridge, observation windows and a dorsal antenna array.
  yard.block(-2, 4.8, 1.6, 6.4, 2.6, 1.2, shadow);
  yard.block(-1.5, 4.8, 2.8, 5.1, 2, 0.55, ivory);
  yard.block(-1.5, 4.8, 3.36, 4.3, 1.6, 0.36, ice, true);
  yard.block(-1.5, 4.8, 3.73, 4.25, 1.32, 0.23, steel);
  for (let i = 0; i < 3; i++) {
    yard.block(-3 + i * 0.86, 4.8, 4, 0.42, 0.58, 1 + i * 0.6, shadow);
    yard.pod(-3 + i * 0.86, 4.8, 5 + i * 0.6, 0.18, 0, i === 2 ? crimson : ivory, true);
  }
  yard.block(-13.1, 0, -1, 1.4, 5.6, 1.26, shadow);
  for (const y of [-1.64, 0, 1.64]) yard.block(-13.72, y, 0.28, 0.5, 1.1, 0, ice, true);
  yard.plate(
    [
      [11, -1.8],
      [15, -1],
      [15, 1],
      [11, 1.8],
    ],
    0.74,
    0.39,
    ivory,
  );
  yard.block(13, 0, 1.14, 2, 0.42, 0, gold, true);
  return yard.finish();
}

export const fleetColors: Record<string, number> = {
  interceptor: 0x48cdff,
  fighter: 0x408aff,
  bomber: 0xffb74c,
  repair: 0x58ffad,
  salvage: 0xffde66,
  jammer: 0xd28aff,
  scout: 0xff3d66,
  ram: 0xff6020,
  bomberHostile: 0xf13920,
  gunship: 0xe0356d,
};

export function fighterHull(kind: string, hostile: boolean) {
  const y = new Yard();
  const tint = fleetColors[kind] ?? crimson;
  const armor = hostile ? 0x96303c : ivory;
  const size = kind === 'interceptor' || kind === 'ram' ? 0.62 : 1;
  y.plate(
    [
      [-2, -size],
      [0.4, -size],
      [3, 0],
      [0.4, size],
      [-2, size],
    ],
    0,
    0.84,
    armor,
  );
  addFlightSurfaces(y, kind, armor, tint);
  if (kind !== 'repair' && kind !== 'jammer') y.block(0.43, 0, 0.86, 1.12, 0.58, 0, tint, true);
  y.block(-1.92, 0, 0.8, 0.52, 1, 0, tint, true);
  return y.finish();
}

function addFlightSurfaces(y: Yard, kind: string, armor: number, tint: number) {
  switch (kind) {
    case 'salvage':
      y.sides(
        [
          [-2, 0],
          [0.4, 0],
          [2.4, 1.7],
          [-1.6, 2],
        ],
        0,
        0.7,
        tint,
      );
      for (const s of [-1, 1]) y.block(1, s * 1.66, 0.5, 3.5, 0.5, 0.3, armor);
      break;
    case 'repair':
      y.block(-0.2, 0, 0, 2.7, 4.6, 0.74, ivory);
      y.block(-0.2, 0, 0.88, 0.8, 3.4, 0, tint, true);
      y.block(-0.2, 0, 0.89, 2, 0.76, 0, tint, true);
      break;
    case 'jammer':
      y.sides(
        [
          [-1.9, 0],
          [1.2, 0],
          [0, 3.1],
        ],
        0,
        0.6,
        tint,
      );
      y.pod(-0.4, 0, 0.8, 1, 0.5, shadow);
      y.pod(-0.4, 0, 1.31, 0.6, 0, tint, true);
      break;
    case 'bomberHostile':
    case 'bomber':
      y.sides(
        [
          [-2, 0],
          [1.5, 0],
          [0.8, 2.6],
          [-2.3, 2],
        ],
        0,
        0.5,
        armor,
      );
      for (const s of [-1, 1]) y.block(-0.6, 1.76 * s, 0.5, 3.9, 0.97, 0.52, tint);
      break;
    case 'gunship':
      y.sides(
        [
          [-1, 0],
          [1, 0],
          [2.5, 2.35],
          [-2, 1.8],
        ],
        0,
        0.76,
        armor,
      );
      for (const s of [-1, 1]) y.block(0.93, 1.6 * s, 0.7, 3.8, 0.45, 0.31, tint, true);
      break;
    case 'ram':
      y.sides(
        [
          [-2, 0],
          [1.5, 0],
          [-2.6, 1.53],
        ],
        0,
        0.42,
        tint,
      );
      y.block(0.55, 0, 0.85, 3.9, 0.42, 0, tint, true);
      break;
    case 'scout':
      y.sides(
        [
          [-1.9, 0.2],
          [2.6, 0],
          [-0.7, 2.25],
        ],
        0,
        0.5,
        tint,
      );
      break;
    default:
      y.sides(
        [
          [-1.65, 0],
          [1.9, 0],
          [-2.55, kind === 'fighter' ? 2.66 : 1.68],
        ],
        0,
        0.4,
        tint,
      );
      for (const s of [-1, 1]) y.block(-1, 1.05 * s, 0.4, 2.48, 0.44, 0.36, armor);
  }
}

export function flagshipHull(index: number) {
  const y = new Yard();
  const tint = [crimson, 0xff7c48, 0xd854ff, 0x71caff, 0xff4c9d, 0xff961b][index - 1];
  const wing = [5.6, 8.9, 6, 4.5, 7, 6.8][index - 1];
  const length = [7, 5, 5.7, 9, 5, 8][index - 1];
  y.sides(
    [
      [-5, 0],
      [length * 0.62, 0],
      [index % 2 ? 2 : -4, wing],
      [-6, wing * 0.56],
    ],
    0,
    1.52,
    0x81253f,
  );
  y.plate(
    [
      [-6, -2],
      [2, -3.3],
      [length, 0],
      [2, 3.3],
      [-6, 2],
    ],
    0.9,
    1.37,
    shadow,
  );
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const offset = s * (2.25 + i * 1.25);
      const x = index === 2 ? -2 * i : 0.55 * i;
      y.block(x, offset, 1.48, 6.7 - i, 1.12, 1.16, i % 2 ? 0x87364f : steel);
      y.block(x - 1, offset, 2.66, 1.9, 0.56, 0, tint, true);
      y.block(x + 3, offset, 1.8, 2.4, 0.42, 0.53, crimson);
    }
    if (index === 3 || index === 6) {
      for (let i = 0; i < 3; i++) y.block(-6 - i * 0.73, s * (1 + i * 1.44), 0.55, 6, 0.56, 0.5, tint);
    }
  }
  y.pod(0, 0, 2.3, 2.48, 1, crimson);
  y.pod(0, 0, 3.32, 1.95, 0.5, shadow);
  y.pod(0, 0, 3.84, 1.35, 0.26, tint, true);
  y.block(length * 0.65, 0, 2.25, length * 0.7, 0.54, 0.48, tint, true);
  return y.finish();
}
