import * as THREE from 'three';

const TAU = 2 * Math.PI;
type Shape = 'ice' | 'prism' | 'bell' | 'rim' | 'plate' | 'beam';
type Triple = [number, number, number];

function geometryFor(shape: Shape) {
  switch (shape) {
    case 'ice': {
      const rock = new THREE.IcosahedronGeometry(1, 1);
      const vertices = rock.getAttribute('position');
      const v = new THREE.Vector3();
      for (let i = 0; i < vertices.count; i++) {
        v.fromBufferAttribute(vertices, i);
        // Equal directions must receive equal displacement along shared edges.
        v.multiplyScalar(0.86 + 0.14 * Math.sin(6 * v.x + 4 * v.y + 7 * v.z));
        vertices.setXYZ(i, v.x, v.y, v.z);
      }
      rock.computeVertexNormals();
      const normals = rock.getAttribute('normal');
      const radial = new THREE.Vector3();
      for (let i = 0; i < vertices.count; i++) {
        v.fromBufferAttribute(normals, i).lerp(radial.fromBufferAttribute(vertices, i), 0.54).normalize();
        normals.setXYZ(i, v.x, v.y, v.z);
      }
      return rock;
    }
    case 'prism': {
      // A bevel and a tapered shaft give the crystal a readable shoulder.
      const prism = new THREE.CylinderGeometry(1, 1, 2, 6, 2).toNonIndexed();
      const p = prism.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        const width = y > 0 ? 0.08 : y < 0 ? 0.78 : 1;
        p.setXYZ(i, p.getX(i) * width, y || 0.48, p.getZ(i) * width);
      }
      prism.computeVertexNormals();
      return prism;
    }
    case 'bell': return new THREE.SphereGeometry(1, 16, 7);
    case 'rim': return new THREE.TorusGeometry(1, 0.055, 5, 28);
    case 'plate': return new THREE.CylinderGeometry(0.86, 1, 2, 6).rotateX(Math.PI / 2);
    case 'beam': return new THREE.CylinderGeometry(0.71, 1, 2, 5);
  }
}

// Keep the key in world space even on rotated, nonuniform instances.
export function createScenerySurface(hazard = false, map: THREE.Texture | null = null, chapter = 0) {
  const material = new THREE.MeshBasicMaterial({ map, vertexColors: hazard, toneMapped: false, fog: false });
  material.onBeforeCompile = shader => {
    shader.uniforms.sector = { value: hazard ? -1 : chapter };
    const layer = 'uniform int sector;\nvarying vec4 vLayer;\n';
    shader.vertexShader = layer + shader.vertexShader.replace('#include <color_vertex>', `
#include <color_vertex>
#include <beginnormal_vertex>
#include <defaultnormal_vertex>
vec3 sun = mat3(viewMatrix) * normalize(vec3(29.,11.,21.));
vec3 n = normalize(transformedNormal);
float key = max(0., dot(n, sun));
float sky = .5 + .5 * dot(n, viewMatrix[1].xyz);
vColor.rgb *= vec3(.04,.08,.15) * (.4 + sky) + vec3(.74,.6,.48) * key;
#ifdef USE_INSTANCING
  vec3 eye = normalize(-(modelViewMatrix * instanceMatrix[3]).xyz);
  float rim = pow(1. - clamp(dot(n, eye), 0., 1.), 2.5);
  vLayer = vec4(position + .007 * instanceMatrix[3].xyz, rim);
  if (sector == 1) vColor.rgb += vec3(.58,.28,.07) * (rim + .13 * (1. + position.y));
  if (sector == 2) vColor.rgb += vec3(.53,.19,.48) * (.08 + rim);
  if (sector >= 3) {
    vColor.rgb = mix(vColor.rgb, vec3(.13,.16,.21) * key, .35) + vec3(.17,.24,.31) * rim;
    if (sector == 5 && instanceColor.g > .089) vColor.rgb += vec3(.88,.32,.07) * (1.4 + key);
  }
#else
  vec3 eye = normalize(-modelViewMatrix[3].xyz);
  vec3 radial = normalize(normalMatrix * position);
  vLayer = vec4(position, dot(radial, normalize(-(modelViewMatrix * vec4(position, 1.)).xyz)));
#endif
float sheen = max(0., dot(reflect(-sun, n), eye));
vColor.rgb += vec3(.08,.09,.1) * key * pow(sheen, 12.);
`);
    // Project the basalt in local space. Mipmaps remove mineral detail in the distance.
    shader.fragmentShader = layer + shader.fragmentShader
      .replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec3 uvw = .39 * vLayer.xyz + vec3(.45,.53,.47);
  vec3 w = abs(cross(dFdx(uvw), dFdy(uvw)));
  w /= max(dot(w, vec3(1.)), .00000001);
  vec3 grain = vec3(texture2D(map, uvw.yz).r, texture2D(map, uvw.xz).r, texture2D(map, uvw.xy).r);
  float stone = dot(grain, w);
  float contrast = sector >= 3 ? 4.3 : 3.4;
  float center = sector >= 3 ? .5 : .388;
  diffuseColor.rgb *= clamp(.95 + contrast * (stone - center), .23, 2.45);
  if (sector == 2) {
    float folds = sin(vMapUv.x * 75.398 + 2.2 * vMapUv.y);
    diffuseColor.rgb *= .91 + .18 * folds * (1. - smoothstep(.02, .08, fwidth(vMapUv.x)));
  }
#endif
`)
      .replace('#include <color_fragment>', `
#include <color_fragment>
if (sector == 2) diffuseColor.rgb += vec3(.11,.26,.32) * vLayer.w;
if (sector >= 3) diffuseColor.rgb += vec3(.08,.09,.12) * vLayer.w;
if (sector < 0) diffuseColor.rgb += vec3(.85,.32,.09) * (1. - smoothstep(.01,.22,abs(vLayer.w)));
`);
  };
  return material;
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

  function build(map: THREE.Texture | null, chapter: number) {
    const group = new THREE.Group();
    const material = createScenerySurface(false, map, chapter);
    for (const [shape, pieces] of batches) {
      const mesh = new THREE.InstancedMesh(geometryFor(shape), material, pieces.length);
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
    const size = 23 + 72 * Math.cos(17 * a) ** 2;
    const r = 1730 + 220 * (1 + Math.sin(41 * a));
    place('ice', [0x8597aa, 0x53647a, 0x89969c][i % 3], a, r, [0, y, 0], [size, size * (0.82 + 0.24 * Math.sin(i)), size], [a, i, a]);
  }
  for (let i = 0; i < 6; i++) {
    const a = TAU * i / 6;
    for (const side of [-1, 1]) {
      for (let j = 0; j < 6; j++) {
        const t = j * 0.24;
        const x = side * (240 + 450 * Math.sin(t));
        const y = -470 + 830 * Math.cos(t);
        const size = 62 + 60 * Math.sin(i + j * 5 + side) ** 2;
        place('ice', j % 2 ? 0x74859a : 0x97a5ad, a, 1790, [x, y, 110 * Math.cos(i + j * 3)],
          [size, size * 1.4, size * 1.04], [j, i + side * t, side * t]);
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
      const z = 95 * Math.sin(j * 4 + i);
      const turn: Triple = [0, 0.17 * Math.sin(i + j), sign > 0 ? Math.PI + tilt : tilt];
      place('prism', j % 2 ? 0xf69052 : 0xffcc79, a, r, [x, y - sign * height, z], [89, height * 1.16, 86], turn);
      place('prism', 0xffefc4, a, r, [x, y - sign * height, z + 65], [18, height * 0.72, 16], turn);
    }
  }
}

function jellyGarden(place: Place) {
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) * TAU / 12;
    const r = 1900 + 125 * Math.sin(5 * i);
    const y = 300 + 260 * Math.sin(i * 4);
    const size = i % 3 === 1 ? 134 : 242;
    place('bell', 0xe380eb, a, r, [0, y + size * 0.32, 0], [size, size * 0.52, size]);
    place('rim', 0xffccfa, a, r, [0, y, 0], [size * 0.84, size * 0.84, size], [Math.PI / 2, 0, 0]);
    place('bell', 0x95edff, a, r, [0, y - 22, 0], [size * 0.48, 77, size * 0.48], [Math.PI, 0, 0]);
    for (let j = -3; j <= 3; j++) {
      for (let k = 0; k < 5 - Math.abs(j % 2); k++) {
        const phase = k * 0.82 + j * 0.5 + i;
        const width = 24 - k * 4;
        const x = j * size * 0.22 + 53 * Math.sin(phase);
        place('beam', j % 2 ? 0xb486d8 : 0xffacd9, a, r, [x, y - 59 - k * 108, 53 * Math.cos(j)], [width, 66, width], [0, 0, Math.PI + 0.38 * Math.cos(phase)]);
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
      const depth = side * 1890 * Math.cos(7 * a);
      const slope = Math.atan2(2380 * Math.sin(7 * a) * side, Math.hypot(r, depth));
      place('prism', side > 0 ? 0x9efaff : 0x869aff, a, r, [0, y * side, 0], [69, 116, 69], [0, Math.atan2(depth, r), slope + Math.PI / 2]);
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
      const turn: Triple = [0.15 - (h - y) / 900, 0.27 * Math.sin(i) - x / 900, i * 0.2];
      place('plate', 0xca93ff, a, r, [x, h, 0], [158, 158, 44], turn);
      place('plate', j ? 0x584092 : 0xce5fb4, a, r, [x, h, 38], [130, 130, 20], turn);
      place('prism', 0xafe9ff, a, r, [x, h, 58], [62, 104, 58], turn);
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
    for (const size of [216, 153, 94]) {
      place('beam', size === 94 ? 0xffdc7f : 0x8c473b, a, 1900, [0, y, 265 - size], [size, 93, size], [Math.PI / 2, 0, 0]);
    }
    for (let j = 0; j < 24; j++) {
      const t = j * TAU / 24;
      const x = 492 * Math.cos(t);
      const h = y + 492 * Math.sin(t);
      place('beam', 0xa34634, a, 1900, [x, h, 26], [62, j % 4 ? 137 : 318, 121], [0, 0, t - Math.PI / 2]);
      place('beam', 0xff7c2a, a, 1900, [x, h, 142], [19, 98, 21], [0, 0, t - Math.PI / 2]);
    }
  }
}

const chapters = [iceReef, crystalFlocks, jellyGarden, silverHelix, mirrorBanks, furnace];

export function createChapterScenery(chapter: number, basalt: THREE.Texture | null = null, plates: THREE.Texture | null = null): THREE.Group {
  const builder = sceneryBuilder();
  const populate = chapters[chapter] ?? iceReef;
  populate(builder.place);
  const group = builder.build(chapter < 3 ? basalt : plates, chapter);
  group.name = `chapter-scenery-${chapter}`;
  return group;
}
