import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PortraitMap, ShipModel } from './types/entities.js';
import { makeGlowTexture, neon } from './utils.js';

// Every ship is built from merged primitives: one dark hull mesh + one HDR neon
// edge-line mesh, so each ship costs only 2 draw calls regardless of part count.

export const SHIP_COLORS: Record<string, number> = {
  player: 0x00f6ff,
  scout: 0xff2fd6,
  kamikaze: 0xff3050,
  gunship: 0xffa030,
  heavy: 0xb44dff,
  elite: 0xaaff20,
  charger: 0xff486a,
  turret: 0x39c0ff,
  healer: 0x6cff8a,
  boss: 0xff2040,
};

export interface SkinDef {
  id: string;
  name: string;
  hex: number;
}

export const SKINS: SkinDef[] = [
  { id: 'cyan', name: '离子青', hex: 0x00f6ff },
  { id: 'magenta', name: '霓虹粉', hex: 0xff2fd6 },
  { id: 'green', name: '翡翠绿', hex: 0x3cff7b },
  { id: 'orange', name: '落日橙', hex: 0xffa030 },
  { id: 'violet', name: '幽能紫', hex: 0x9d4dff },
  { id: 'white', name: '极地白', hex: 0xeaffff },
  // reward skins gated by lifetime score (src/progression.js)
  { id: 'gold', name: '鎏金', hex: 0xffd042 },
  { id: 'crimson', name: '绯红', hex: 0xff3860 },
  { id: 'sakura', name: '樱瓣粉', hex: 0xff9ec6 },
];

interface ShipMats {
  fill: THREE.MeshBasicMaterial;
  line: THREE.LineBasicMaterial;
}

interface HullGeo {
  fill: THREE.BufferGeometry;
  edge: THREE.BufferGeometry;
}

interface PlayerShipAssets extends HullGeo {
  radius: number;
  mounts: THREE.Vector3[];
  engines: THREE.Vector3[];
  engineScale: number;
}

interface EnemyShipAssets extends HullGeo {
  radius: number;
  engines: THREE.Vector3[];
  engineScale: number;
  mats: ShipMats;
  engineMatShared?: THREE.SpriteMaterial;
}

interface Persona {
  captain: string;
  portrait: PortraitMap;
  quips: string[];
}

export interface PlayerVariant {
  id: string;
  name: string;
  desc: string;
  build: () => PlayerShipAssets;
  persona: Persona;
}

interface BossVariant {
  variantName: string;
  color: number;
  // 指向 BOSS_PATTERN_CYCLES 的行，决定该变体用哪套弹幕组合。
  patternCycleIndex: number;
  // 可选数值覆盖；缺省时回退 BossKind 基础值。
  hpScaleOverride?: number;
  movementOverride?: { far: number; near: number; speed: number };
}

interface BossKind {
  name: string;
  color: number;
  persona: string;
  portrait: PortraitMap;
  mood: string;
  intro: string;
  variants: BossVariant[];
}

let glowTex: THREE.Texture | null = null;
function getGlowTex(): THREE.Texture {
  if (!glowTex) glowTex = makeGlowTexture();
  return glowTex;
}

// transform a geometry in place
function T(geo: THREE.BufferGeometry, p: number[] = [0, 0, 0], r: number[] = [0, 0, 0], s: number | number[] = 1): THREE.BufferGeometry {
  const sc = Array.isArray(s) ? s : [s, s, s];
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...p),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)),
    new THREE.Vector3(...sc),
  );
  geo.applyMatrix4(m);
  return geo;
}

function buildHull(parts: THREE.BufferGeometry[], edgeAngle = 20): HullGeo {
  const edges = parts.map((g) => new THREE.EdgesGeometry(g, edgeAngle));
  const fill = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  const edge = mergeGeometries(edges);
  parts.forEach((g) => { g.dispose(); });
  edges.forEach((g) => { g.dispose(); });
  return { fill, edge };
}

function makeMats(hex: number, tintHex: number, lineIntensity = 1.9): ShipMats {
  return {
    fill: new THREE.MeshBasicMaterial({
      color: tintHex,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 1,
    }),
    line: new THREE.LineBasicMaterial({ color: neon(hex, lineIntensity), toneMapped: false }),
  };
}

const HPI = Math.PI / 2;

function addPlayerUpgradeModules(
  group: THREE.Group,
  fillMat: THREE.MeshBasicMaterial,
  lineMat: THREE.LineBasicMaterial,
): { modules: THREE.Group[]; dispose: () => void } {
  const modules: THREE.Group[] = [];
  const moduleGeometries: THREE.BufferGeometry[] = [];
  const addModule = (parts: THREE.BufferGeometry[]) => {
    const { fill, edge } = buildHull(parts, 18);
    const module = new THREE.Group();
    module.add(new THREE.Mesh(fill, fillMat), new THREE.LineSegments(edge, lineMat));
    module.visible = false;
    group.add(module);
    modules.push(module);
    moduleGeometries.push(fill, edge);
  };

  // Geometry is allocated with the hull, then revealed at upgrade milestones.
  addModule([
    T(new THREE.OctahedronGeometry(0.34, 0), [0, 0.72, 0.35], [0, 0, 0], [0.8, 0.55, 1.5]),
  ]);
  addModule([
    T(new THREE.ConeGeometry(0.18, 1.15, 4), [2.85, 0.28, 0.65], [0, 0, -0.28]),
    T(new THREE.ConeGeometry(0.18, 1.15, 4), [-2.85, 0.28, 0.65], [0, 0, 0.28]),
  ]);
  addModule([
    T(new THREE.CylinderGeometry(0.11, 0.16, 1.8, 6), [1.75, -0.25, -1.05], [-HPI, 0, 0]),
    T(new THREE.CylinderGeometry(0.11, 0.16, 1.8, 6), [-1.75, -0.25, -1.05], [-HPI, 0, 0]),
  ]);
  addModule([
    T(new THREE.TorusGeometry(1.0, 0.07, 5, 28), [0, 0.05, 2.25]),
  ]);

  return {
    modules,
    dispose: () => moduleGeometries.forEach((geo) => {
      geo.dispose();
    }),
  };
}

/* ---------------- builders (forward = -Z) ---------------- */

/* ===== player variants: detailed fighter hulls ===== */

// 疾风 - balanced multirole fighter: slender nose, canards, swept wings,
// wingtip fins, twin engines, dorsal spine and antenna mast
function buildInterceptor(): PlayerShipAssets {
  const parts = [
    T(new THREE.ConeGeometry(0.45, 3.2, 6), [0, 0, -2.6], [-HPI, 0, 0]),                 // nose
    T(new THREE.CylinderGeometry(0.55, 0.68, 3.6, 6), [0, 0, -0.4], [-HPI, 0, 0]),       // fuselage
    T(new THREE.OctahedronGeometry(0.5, 0), [0, 0.52, -1.15], [0, 0, 0], [0.55, 0.4, 1.2]), // canopy
    T(new THREE.BoxGeometry(0.26, 0.3, 2.4), [0, 0.52, 0.6]),                            // dorsal spine
    T(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 4), [0, 0.95, 0.1]),                   // antenna mast
    T(new THREE.BoxGeometry(2.9, 0.07, 1.6), [1.9, -0.06, 0.75], [0, -0.35, 0.06]),      // wings
    T(new THREE.BoxGeometry(2.9, 0.07, 1.6), [-1.9, -0.06, 0.75], [0, 0.35, -0.06]),
    T(new THREE.BoxGeometry(0.06, 0.6, 0.95), [3.1, 0.22, 1.05], [0, 0, -0.12]),         // wingtip fins
    T(new THREE.BoxGeometry(0.06, 0.6, 0.95), [-3.1, 0.22, 1.05], [0, 0, 0.12]),
    T(new THREE.BoxGeometry(1.1, 0.05, 0.6), [0.95, 0.1, -1.5], [0, -0.3, 0]),           // canards
    T(new THREE.BoxGeometry(1.1, 0.05, 0.6), [-0.95, 0.1, -1.5], [0, 0.3, 0]),
    T(new THREE.BoxGeometry(0.07, 1.05, 1.25), [0, 0.75, 1.55], [0.14, 0, 0]),           // vertical stabilizer
    T(new THREE.BoxGeometry(0.06, 0.45, 0.8), [0, -0.55, 1.6], [-0.1, 0, 0]),            // ventral fin
    T(new THREE.CylinderGeometry(0.3, 0.4, 1.6, 6), [0.58, -0.1, 1.85], [-HPI, 0, 0]),   // engines
    T(new THREE.CylinderGeometry(0.3, 0.4, 1.6, 6), [-0.58, -0.1, 1.85], [-HPI, 0, 0]),
  ];
  return {
    ...buildHull(parts),
    radius: 2.4,
    mounts: [new THREE.Vector3(1.9, -0.12, 0.2), new THREE.Vector3(-1.9, -0.12, 0.2)],
    engines: [new THREE.Vector3(0.58, -0.1, 2.75), new THREE.Vector3(-0.58, -0.1, 2.75)],
    engineScale: 1.5,
  };
}

// 重锤 - heavy twin-hull strike gunship: side hulls with forward cannons,
// thick delta wings, twin tails, four engines
function buildStriker(): PlayerShipAssets {
  const parts = [
    T(new THREE.BoxGeometry(1.5, 0.8, 4.2)),                                              // central hull
    T(new THREE.ConeGeometry(0.72, 1.8, 4), [0, 0, -2.9], [-HPI, 0, Math.PI / 4]),        // nose wedge
    T(new THREE.OctahedronGeometry(0.55, 0), [0, 0.62, -1.1], [0, 0, 0], [0.6, 0.42, 1.15]), // canopy
    T(new THREE.CylinderGeometry(0.5, 0.62, 3.4, 6), [1.5, 0, 0.5], [-HPI, 0, 0]),        // side hulls
    T(new THREE.CylinderGeometry(0.5, 0.62, 3.4, 6), [-1.5, 0, 0.5], [-HPI, 0, 0]),
    T(new THREE.ConeGeometry(0.5, 1.3, 6), [1.5, 0, -1.85], [-HPI, 0, 0]),                // hull noses
    T(new THREE.ConeGeometry(0.5, 1.3, 6), [-1.5, 0, -1.85], [-HPI, 0, 0]),
    T(new THREE.CylinderGeometry(0.12, 0.12, 2.4, 5), [1.5, -0.3, -2.6], [-HPI, 0, 0]),   // cannons
    T(new THREE.CylinderGeometry(0.12, 0.12, 2.4, 5), [-1.5, -0.3, -2.6], [-HPI, 0, 0]),
    T(new THREE.BoxGeometry(3.2, 0.09, 1.9), [2.7, -0.1, 1.0], [0, -0.25, 0.08]),         // delta wings
    T(new THREE.BoxGeometry(3.2, 0.09, 1.9), [-2.7, -0.1, 1.0], [0, 0.25, -0.08]),
    T(new THREE.BoxGeometry(0.07, 1.0, 1.1), [0.8, 0.8, 1.7], [0.1, 0, -0.15]),           // twin tails
    T(new THREE.BoxGeometry(0.07, 1.0, 1.1), [-0.8, 0.8, 1.7], [0.1, 0, 0.15]),
    T(new THREE.CylinderGeometry(0.28, 0.36, 1.2, 6), [0.45, -0.15, 2.3], [-HPI, 0, 0]),  // center engines
    T(new THREE.CylinderGeometry(0.28, 0.36, 1.2, 6), [-0.45, -0.15, 2.3], [-HPI, 0, 0]),
  ];
  return {
    ...buildHull(parts),
    radius: 3.0,
    mounts: [new THREE.Vector3(1.5, -0.3, -3.6), new THREE.Vector3(-1.5, -0.3, -3.6)],
    engines: [
      new THREE.Vector3(1.5, 0, 2.35), new THREE.Vector3(-1.5, 0, 2.35),
      new THREE.Vector3(0.45, -0.15, 3.0), new THREE.Vector3(-0.45, -0.15, 3.0),
    ],
    engineScale: 1.35,
  };
}

// 幻影 - sleek stealth delta wing: blended body, needle nose, canted rudders,
// wide wing extensions with upturned tips, one main + two mini engines
function buildPhantom(): PlayerShipAssets {
  const parts = [
    T(new THREE.OctahedronGeometry(1, 0), [0, 0, 0.3], [0, 0, 0], [2.5, 0.38, 2.3]),      // blended delta body
    T(new THREE.ConeGeometry(0.3, 2.8, 5), [0, 0.02, -2.6], [-HPI, 0, 0]),                // needle nose
    T(new THREE.OctahedronGeometry(0.42, 0), [0, 0.4, -0.85], [0, 0, 0], [0.6, 0.42, 1.05]), // canopy
    T(new THREE.BoxGeometry(2.3, 0.05, 1.5), [2.3, 0, 0.85], [0, -0.42, 0.05]),           // wing extensions
    T(new THREE.BoxGeometry(2.3, 0.05, 1.5), [-2.3, 0, 0.85], [0, 0.42, -0.05]),
    T(new THREE.BoxGeometry(0.05, 0.7, 0.85), [3.25, 0.28, 1.25], [0, 0, -0.42]),         // upturned tips
    T(new THREE.BoxGeometry(0.05, 0.7, 0.85), [-3.25, 0.28, 1.25], [0, 0, 0.42]),
    T(new THREE.BoxGeometry(0.06, 0.95, 0.95), [0.55, 0.55, 1.45], [0.1, 0, -0.5]),       // canted rudders
    T(new THREE.BoxGeometry(0.06, 0.95, 0.95), [-0.55, 0.55, 1.45], [0.1, 0, 0.5]),
    T(new THREE.CylinderGeometry(0.42, 0.52, 1.5, 6), [0, -0.05, 1.95], [-HPI, 0, 0]),    // main engine
    T(new THREE.CylinderGeometry(0.16, 0.22, 1.0, 5), [1.05, -0.08, 1.7], [-HPI, 0, 0]),  // mini engines
    T(new THREE.CylinderGeometry(0.16, 0.22, 1.0, 5), [-1.05, -0.08, 1.7], [-HPI, 0, 0]),
  ];
  return {
    ...buildHull(parts),
    radius: 2.2,
    mounts: [new THREE.Vector3(0.95, -0.1, -1.0), new THREE.Vector3(-0.95, -0.1, -1.0)],
    engines: [
      new THREE.Vector3(0, -0.05, 2.8),
      new THREE.Vector3(1.05, -0.08, 2.3), new THREE.Vector3(-1.05, -0.08, 2.3),
    ],
    engineScale: 1.45,
  };
}

export const PLAYER_VARIANTS: PlayerVariant[] = [
  {
    id: 'interceptor',
    name: '疾风',
    desc: '均衡 · 多用途战机',
    build: buildInterceptor,
    persona: {
      captain: '林夜',
      portrait: {
        neutral: '/story/linye-neutral.webp',
        smile: '/story/linye-smile.webp',
        serious: '/story/linye-serious.webp',
        battle: '/story/linye-battle.webp',
      },
      quips: ['疾风过境，不留痕迹。', '机动就是我们最好的装甲。'],
    },
  },
  {
    id: 'striker',
    name: '重锤',
    desc: '重装 · 强袭炮艇',
    build: buildStriker,
    persona: {
      captain: '雷瑾',
      portrait: {
        neutral: '/story/leijun-neutral.webp',
        smile: '/story/leijun-smile.webp',
        serious: '/story/leijun-serious.webp',
        battle: '/story/leijun-battle.webp',
      },
      quips: ['重锤落处，阵地易主。', '扛得住，才打得穿。'],
    },
  },
  {
    id: 'phantom',
    name: '幻影',
    desc: '高速 · 隐身轻锐',
    build: buildPhantom,
    persona: {
      captain: '霜',
      portrait: {
        neutral: '/story/shuang-neutral.webp',
        smile: '/story/shuang-smile.webp',
        serious: '/story/shuang-serious.webp',
        battle: '/story/shuang-battle.webp',
      },
      quips: ['你看不见我，却已经输了。', '隐身，是主动挑选战场。'],
    },
  },
];

const playerCache: Record<string, PlayerShipAssets> = {};

export function createPlayerShip(variantId: string, skinHex: number): ShipModel {
  const variant = PLAYER_VARIANTS.find((v) => v.id === variantId) || PLAYER_VARIANTS[0];
  if (!playerCache[variant.id]) playerCache[variant.id] = variant.build();
  const a = playerCache[variant.id];

  const fillMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(skinHex).multiplyScalar(0.05),
    polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 1,
  });
  const lineMat = new THREE.LineBasicMaterial({ color: neon(skinHex, 2.1), toneMapped: false });
  const engMat = new THREE.SpriteMaterial({
    map: getGlowTex(), color: neon(skinHex, 1.4),
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });

  const group = new THREE.Group();
  group.add(new THREE.Mesh(a.fill, fillMat), new THREE.LineSegments(a.edge, lineMat));
  const upgradeVisuals = addPlayerUpgradeModules(group, fillMat, lineMat);
  const engines = [];
  for (const p of a.engines) {
    const s = new THREE.Sprite(engMat);
    s.position.copy(p);
    s.scale.setScalar(a.engineScale);
    group.add(s);
    engines.push(s);
  }
  group.userData = {
    type: 'player', radius: a.radius, engines, lineMat,
    mounts: a.mounts.map((m) => m.clone()),
    upgradeModules: upgradeVisuals.modules,
    upgradeThresholds: [1, 3, 6, 10],
    dispose: () => {
      upgradeVisuals.dispose();
      fillMat.dispose();
      lineMat.dispose();
      engMat.dispose();
    },
  };
  return group;
}

let wingmanAssets: PlayerShipAssets | null = null;

function buildWingmanFighter(): PlayerShipAssets {
  const parts = [
    // 无座舱中央核心。环形传感器朝向机首，轮廓与玩家飞机完全分开。
    T(new THREE.OctahedronGeometry(0.82, 0), [0, 0, 0.1], [0, 0, 0], [1.2, 0.5, 1.55]),
    T(new THREE.TorusGeometry(0.68, 0.1, 6, 20), [0, 0, -0.72]),
    T(new THREE.ConeGeometry(0.34, 1.2, 8), [0, 0, -1.55], [-HPI, 0, 0]),
    // 四片分离式翼面围绕核心布置，形成机器人无人机的机械花瓣轮廓。
    T(new THREE.BoxGeometry(2.15, 0.08, 0.7), [1.38, 0, 0.15], [0, -0.48, 0.08]),
    T(new THREE.BoxGeometry(2.15, 0.08, 0.7), [-1.38, 0, 0.15], [0, 0.48, -0.08]),
    T(new THREE.BoxGeometry(1.5, 0.07, 0.5), [2.15, 0.12, 0.88], [0.08, -0.72, 0.18]),
    T(new THREE.BoxGeometry(1.5, 0.07, 0.5), [-2.15, 0.12, 0.88], [0.08, 0.72, -0.18]),
    T(new THREE.OctahedronGeometry(0.42, 0), [2.05, 0, 0.45], [0, 0, 0], [1.15, 0.42, 1.4]),
    T(new THREE.OctahedronGeometry(0.42, 0), [-2.05, 0, 0.45], [0, 0, 0], [1.15, 0.42, 1.4]),
    // 短天线、尾叉和三组推进器让它看起来像自主战斗机器人。
    T(new THREE.ConeGeometry(0.11, 0.85, 5), [0.55, 0.45, -0.18], [0.2, 0, -0.18]),
    T(new THREE.ConeGeometry(0.11, 0.85, 5), [-0.55, 0.45, -0.18], [0.2, 0, 0.18]),
    T(new THREE.BoxGeometry(0.42, 0.07, 1.2), [0.72, 0, 1.25], [0, -0.28, 0.04]),
    T(new THREE.BoxGeometry(0.42, 0.07, 1.2), [-0.72, 0, 1.25], [0, 0.28, -0.04]),
    T(new THREE.CylinderGeometry(0.28, 0.38, 1.1, 7), [0, -0.08, 1.55], [-HPI, 0, 0]),
  ];
  return {
    ...buildHull(parts),
    radius: 2.2,
    mounts: [new THREE.Vector3(1.82, -0.08, -0.1), new THREE.Vector3(-1.82, -0.08, -0.1)],
    engines: [
      new THREE.Vector3(0, -0.08, 2.15),
      new THREE.Vector3(2.05, 0, 1.5),
      new THREE.Vector3(-2.05, 0, 1.5),
    ],
    engineScale: 1.05,
  };
}

export function createWingmanShip(skinHex: number): ShipModel {
  if (!wingmanAssets) wingmanAssets = buildWingmanFighter();
  const a = wingmanAssets;
  const fillMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(skinHex).multiplyScalar(0.06),
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 1,
  });
  const lineMat = new THREE.LineBasicMaterial({ color: neon(skinHex, 2.1), toneMapped: false });
  const engMat = new THREE.SpriteMaterial({
    map: getGlowTex(),
    color: neon(skinHex, 1.4),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(a.fill, fillMat), new THREE.LineSegments(a.edge, lineMat));
  const sensorMat = new THREE.MeshBasicMaterial({
    color: neon(0x7af7ff, 2.5),
    toneMapped: false,
  });
  const sensorHaloMat = new THREE.MeshBasicMaterial({
    color: neon(skinHex, 1.7),
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const sensorCore = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), sensorMat);
  sensorCore.position.set(0, 0, -1.42);
  sensorCore.scale.set(1, 0.72, 0.55);
  const sensorHalo = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.035, 6, 24), sensorHaloMat);
  sensorHalo.position.set(0, 0, -1.43);
  group.add(sensorCore, sensorHalo);
  const engines: THREE.Sprite[] = [];
  for (const p of a.engines) {
    const engine = new THREE.Sprite(engMat);
    engine.position.copy(p);
    engine.scale.setScalar(a.engineScale);
    group.add(engine);
    engines.push(engine);
  }
  group.userData = {
    type: 'wingman',
    autonomous: true,
    pilotPersona: '星羽',
    radius: a.radius,
    engines,
    lineMat,
    mounts: a.mounts.map((mount) => mount.clone()),
    dispose: () => {
      fillMat.dispose();
      lineMat.dispose();
      engMat.dispose();
      sensorMat.dispose();
      sensorHaloMat.dispose();
      sensorCore.geometry.dispose();
      sensorHalo.geometry.dispose();
    },
  };
  return group;
}

function buildScout(): EnemyShipAssets {
  const parts = [
    T(new THREE.OctahedronGeometry(0.78, 0), [0, 0, 0], [0, 0, 0], [0.8, 0.55, 2.5]),
  ];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    parts.push(T(new THREE.BoxGeometry(0.07, 1.55, 0.95),
      [-Math.sin(a) * 0.72, Math.cos(a) * 0.72, 0.9], [0, 0, a]));
  }
  return {
    ...buildHull(parts),
    mats: makeMats(SHIP_COLORS.scout, 0x140418, 1.9),
    radius: 1.8,
    engines: [new THREE.Vector3(0, 0, 1.85)],
    engineScale: 1.6,
  };
}

function buildKamikaze(): EnemyShipAssets {
  const parts = [T(new THREE.OctahedronGeometry(0.9, 0))];
  const dirs = [
    [[0, 0, -HPI], [0.98, 0, 0]], [[0, 0, HPI], [-0.98, 0, 0]],
    [[0, 0, 0], [0, 0.98, 0]], [[Math.PI, 0, 0], [0, -0.98, 0]],
    [[HPI, 0, 0], [0, 0, 0.98]], [[-HPI, 0, 0], [0, 0, -0.98]],
  ];
  for (const [rot, pos] of dirs) {
    parts.push(T(new THREE.ConeGeometry(0.24, 1.55, 4), pos as number[], rot as number[]));
  }
  return {
    ...buildHull(parts),
    mats: makeMats(SHIP_COLORS.kamikaze, 0x180406, 2.0),
    radius: 1.7,
    engines: [new THREE.Vector3(0, 0, 0)],
    engineScale: 2.4,
  };
}

function buildGunship(): EnemyShipAssets {
  const parts = [
    T(new THREE.BoxGeometry(2.6, 0.78, 2.5)),
    T(new THREE.ConeGeometry(0.58, 1.7, 4), [0, 0, -2.0], [-HPI, 0, Math.PI / 4]),
    T(new THREE.CylinderGeometry(0.44, 0.44, 2.5, 6), [1.85, 0, 0.25], [-HPI, 0, 0]),
    T(new THREE.CylinderGeometry(0.44, 0.44, 2.5, 6), [-1.85, 0, 0.25], [-HPI, 0, 0]),
    T(new THREE.CylinderGeometry(0.1, 0.12, 1.7, 5), [1.85, 0, -1.6], [-HPI, 0, 0]),
    T(new THREE.CylinderGeometry(0.1, 0.12, 1.7, 5), [-1.85, 0, -1.6], [-HPI, 0, 0]),
    T(new THREE.BoxGeometry(0.09, 1.0, 1.3), [0, 0.85, 0.65], [0.15, 0, 0]),
  ];
  return {
    ...buildHull(parts),
    mats: makeMats(SHIP_COLORS.gunship, 0x160e02, 1.8),
    radius: 3.0,
    engines: [new THREE.Vector3(1.85, 0, 1.75), new THREE.Vector3(-1.85, 0, 1.75)],
    engineScale: 1.5,
  };
}

function buildHeavy(): EnemyShipAssets {
  const parts = [
    T(new THREE.CylinderGeometry(1.05, 1.4, 6.6, 6), [0, 0, 0], [-HPI, 0, 0]),
    T(new THREE.ConeGeometry(0.55, 2.2, 6), [0, 0, -4.3], [-HPI, 0, 0]),
    T(new THREE.BoxGeometry(1.15, 0.85, 1.7), [0, 1.15, 1.0]),
  ];
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i / 4) * Math.PI * 2;
    parts.push(T(new THREE.BoxGeometry(0.1, 2.3, 1.5),
      [-Math.sin(a) * 1.55, Math.cos(a) * 1.55, 2.0], [0, 0, a]));
  }
  return {
    ...buildHull(parts),
    mats: makeMats(SHIP_COLORS.heavy, 0x0c0416, 1.8),
    radius: 4.6,
    engines: [new THREE.Vector3(0.6, -0.35, 3.5), new THREE.Vector3(-0.6, -0.35, 3.5), new THREE.Vector3(0, 0.5, 3.5)],
    engineScale: 1.8,
  };
}

// 精英导弹艇 - angular missile frigate: long hull, twin missile pods,
// radar mast, dorsal/ventral fins
function buildElite(): EnemyShipAssets {
  const parts = [
    T(new THREE.BoxGeometry(1.0, 0.7, 3.8)),                                             // hull
    T(new THREE.ConeGeometry(0.55, 1.5, 4), [0, 0, -2.55], [-HPI, 0, Math.PI / 4]),      // prow wedge
    T(new THREE.BoxGeometry(0.72, 0.5, 1.7), [0.98, 0.28, 0.3], [0, 0, 0.12]),           // missile pods
    T(new THREE.BoxGeometry(0.72, 0.5, 1.7), [-0.98, 0.28, 0.3], [0, 0, -0.12]),
    T(new THREE.CylinderGeometry(0.05, 0.05, 1.0, 4), [0, 0.85, -0.6]),                  // radar mast
    T(new THREE.OctahedronGeometry(0.2, 0), [0, 1.4, -0.6]),                             // radar dome
    T(new THREE.BoxGeometry(0.06, 0.85, 1.0), [0, 0.72, 1.55], [0.12, 0, 0]),            // dorsal fin
    T(new THREE.BoxGeometry(0.06, 0.6, 0.85), [0, -0.62, 1.6], [-0.1, 0, 0]),            // ventral fin
    T(new THREE.CylinderGeometry(0.26, 0.34, 1.3, 6), [0.5, -0.1, 2.15], [-HPI, 0, 0]),  // engines
    T(new THREE.CylinderGeometry(0.26, 0.34, 1.3, 6), [-0.5, -0.1, 2.15], [-HPI, 0, 0]),
  ];
  return {
    ...buildHull(parts),
    mats: makeMats(SHIP_COLORS.elite, 0x101402, 2.0),
    radius: 2.6,
    engines: [new THREE.Vector3(0.5, -0.1, 2.9), new THREE.Vector3(-0.5, -0.1, 2.9)],
    engineScale: 1.5,
  };
}

// 冲锋型：尖刺箭头造型，朝玩家直冲，接触高伤。
function buildCharger(): EnemyShipAssets {
  const parts = [
    T(new THREE.ConeGeometry(0.6, 3.0, 5), [0, 0, 1.0], [-HPI, 0, 0]),
    T(new THREE.OctahedronGeometry(0.7, 0), [0, 0, -0.6]),
    T(new THREE.BoxGeometry(0.1, 1.2, 0.7), [0.55, 0, -0.4], [0, 0, 0.5]),
    T(new THREE.BoxGeometry(0.1, 1.2, 0.7), [-0.55, 0, -0.4], [0, 0, -0.5]),
  ];
  return {
    ...buildHull(parts),
    mats: makeMats(SHIP_COLORS.charger, 0x180409, 2.1),
    radius: 1.9,
    engines: [new THREE.Vector3(0, 0, -1.4)],
    engineScale: 1.8,
  };
}

// 炮台型：固定不动，环形炮座，只朝玩家开火。
function buildTurret(): EnemyShipAssets {
  const parts = [
    T(new THREE.CylinderGeometry(1.3, 1.6, 1.1, 7), [0, 0, 0], [HPI, 0, 0]),
    T(new THREE.OctahedronGeometry(0.9, 0), [0, 0, 0.4]),
    T(new THREE.BoxGeometry(0.18, 0.18, 1.6), [0.5, 0, 0.9]),
    T(new THREE.BoxGeometry(0.18, 0.18, 1.6), [-0.5, 0, 0.9]),
    T(new THREE.BoxGeometry(0.18, 0.18, 1.6), [0, 0.5, 0.9]),
    T(new THREE.BoxGeometry(0.18, 0.18, 1.6), [0, -0.5, 0.9]),
  ];
  return {
    ...buildHull(parts),
    mats: makeMats(SHIP_COLORS.turret, 0x041820, 2.0),
    radius: 2.0,
    engines: [new THREE.Vector3(0, 0, 0)],
    engineScale: 1.4,
  };
}

// 治疗型：碟形机体，缓慢游弋，给附近友方回血。
function buildHealer(): EnemyShipAssets {
  const parts = [
    T(new THREE.CylinderGeometry(1.5, 1.1, 0.5, 8), [0, 0, 0], [HPI, 0, 0]),
    T(new THREE.OctahedronGeometry(0.8, 0), [0, 0, 0.35]),
    T(new THREE.TorusGeometry(1.5, 0.12, 4, 18), [0, 0, 0.1], [HPI, 0, 0]),
    T(new THREE.BoxGeometry(0.1, 0.1, 0.9), [0, 0, 1.0], [0, 0, 0]),
  ];
  return {
    ...buildHull(parts),
    mats: makeMats(SHIP_COLORS.healer, 0x03160a, 2.0),
    radius: 1.9,
    engines: [new THREE.Vector3(0, 0, 1.0)],
    engineScale: 1.5,
  };
}

const cache: Record<string, EnemyShipAssets> = {};
const BUILDERS: Record<string, () => EnemyShipAssets> = {
  scout: buildScout,
  kamikaze: buildKamikaze,
  gunship: buildGunship,
  heavy: buildHeavy,
  elite: buildElite,
  charger: buildCharger,
  turret: buildTurret,
  healer: buildHealer,
};

export function getAssets(type: string): EnemyShipAssets {
  if (!cache[type]) cache[type] = BUILDERS[type]();
  return cache[type];
}

export function createShip(type: string, ownEngineMat = false): THREE.Group {
  const a = getAssets(type);
  const group = new THREE.Group();
  const fill = new THREE.Mesh(a.fill, a.mats.fill);
  const line = new THREE.LineSegments(a.edge, a.mats.line);
  group.add(fill, line);

  const engines = [];
  let engMat = a.engineMatShared;
  if (!engMat || ownEngineMat) {
    engMat = new THREE.SpriteMaterial({
      map: getGlowTex(),
      color: neon(SHIP_COLORS[type], 1.4),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    if (!ownEngineMat) a.engineMatShared = engMat;
  }
  for (const p of a.engines) {
    const s = new THREE.Sprite(engMat);
    s.position.copy(p);
    s.scale.setScalar(a.engineScale);
    group.add(s);
    engines.push(s);
  }
  group.userData = { type, radius: a.radius, engines, lineMat: a.mats.line };
  return group;
}

/* ---------------- bosses (6 kinds) ---------------- */

export const BOSS_KINDS: BossKind[] = [
  {
    name: '无畏级 · 环带关卡',
    color: 0xff2040,
    persona: '青蛙提督 · 诺娃',
    portrait: {
      neutral: '/story/nova-neutral.webp',
      smile: '/story/nova-smile.webp',
      serious: '/story/nova-serious.webp',
      battle: '/story/nova-battle.webp',
    },
    mood: 'serious',
    intro: '呱。这里归我管。交出航标碎片，或者陪我打完这一轮。',
    variants: [
      { variantName: '环带关卡 · 标准', color: 0xff2040, patternCycleIndex: 0 },
      { variantName: '环带关卡 · 炽核', color: 0xff5a00, patternCycleIndex: 0, hpScaleOverride: 1.2, movementOverride: { far: 260, near: 175, speed: 13 } },
      { variantName: '环带关卡 · 霜环', color: 0x40c8ff, patternCycleIndex: 1, movementOverride: { far: 300, near: 200, speed: 12 } },
    ],
  },
  {
    name: '歼灭爪 · 橙羽游侠',
    color: 0xff6020,
    persona: '鸭子游侠 · 赤喙',
    portrait: {
      neutral: '/story/scorpion-neutral.webp',
      smile: '/story/scorpion-smile.webp',
      serious: '/story/scorpion-serious.webp',
      battle: '/story/scorpion-battle.webp',
    },
    mood: 'battle',
    intro: '嘎！总算等到对手了。追上我的尾旋，坐标碎片就归你。',
    variants: [
      { variantName: '橙羽游侠 · 标准', color: 0xff6020, patternCycleIndex: 1 },
      { variantName: '橙羽游侠 · 疾袭', color: 0xffd042, patternCycleIndex: 1, hpScaleOverride: 0.75, movementOverride: { far: 200, near: 120, speed: 22 } },
      { variantName: '橙羽游侠 · 幽鸣', color: 0x9d4dff, patternCycleIndex: 2 },
    ],
  },
  {
    name: '虚空巢主 · 星丝之环',
    color: 0xff20a0,
    persona: '珠颈斑鸠 · 织梦',
    portrait: {
      neutral: '/story/weaver-neutral.webp',
      smile: '/story/weaver-smile.webp',
      serious: '/story/weaver-serious.webp',
      battle: '/story/weaver-battle.webp',
    },
    mood: 'serious',
    intro: '咕咕。黑洞已经占了我的窝。想过去，就先让我看看你飞得稳不稳。',
    variants: [
      { variantName: '星丝之环 · 标准', color: 0xff20a0, patternCycleIndex: 2 },
      { variantName: '星丝之环 · 重巢', color: 0xff3860, patternCycleIndex: 2, hpScaleOverride: 1.4, movementOverride: { far: 350, near: 250, speed: 7 } },
      { variantName: '星丝之环 · 静渊', color: 0x3cff7b, patternCycleIndex: 0 },
    ],
  },
  {
    name: '棱晶要塞 · 霜辉之冠',
    color: 0x40c8ff,
    persona: '雪兔执政 · 霜辉',
    portrait: {
      neutral: '/story/rabbit-neutral.webp',
      smile: '/story/rabbit-smile.webp',
      serious: '/story/rabbit-serious.webp',
      battle: '/story/rabbit-battle.webp',
    },
    mood: 'serious',
    intro: '耳朵长只是为了提早听见挑战。航标冻在冠上了，想拿就先融化我的棱镜。',
    variants: [
      { variantName: '霜辉之冠 · 标准', color: 0x40c8ff, patternCycleIndex: 3 },
      { variantName: '霜辉之冠 · 棱爆', color: 0x80f0ff, patternCycleIndex: 3, hpScaleOverride: 1.25, movementOverride: { far: 280, near: 180, speed: 15 } },
      { variantName: '霜辉之冠 · 寒啸', color: 0x9d4dff, patternCycleIndex: 4 },
    ],
  },
  {
    name: '回声信使 · 残翼电台',
    color: 0xff9ec6,
    persona: '鹦鹉信使 · 残羽',
    portrait: {
      neutral: '/story/parrot-neutral.webp',
      smile: '/story/parrot-smile.webp',
      serious: '/story/parrot-serious.webp',
      battle: '/story/parrot-battle.webp',
    },
    mood: 'battle',
    intro: '公共频道测试：你追不上我。再播送一遍——你、追、不、上、我。',
    variants: [
      { variantName: '残翼信使 · 标准', color: 0xff9ec6, patternCycleIndex: 4 },
      { variantName: '残翼信使 · 疾羽', color: 0xff5e9a, patternCycleIndex: 4, hpScaleOverride: 0.8, movementOverride: { far: 230, near: 150, speed: 20 } },
      { variantName: '残翼信使 · 幽环', color: 0x3cff7b, patternCycleIndex: 0 },
    ],
  },
  {
    name: '熔炉暴君 · 余烬之主',
    color: 0xffa030,
    persona: '烈鬃战马 · 炽核',
    portrait: {
      neutral: '/story/horse-neutral.webp',
      smile: '/story/horse-smile.webp',
      serious: '/story/horse-serious.webp',
      battle: '/story/horse-battle.webp',
    },
    mood: 'serious',
    intro: '黑洞吞不掉我的鬃火。跟上蹄声，才有资格问我要最后一枚坐标。',
    variants: [
      { variantName: '余烬之主 · 标准', color: 0xffa030, patternCycleIndex: 5 },
      { variantName: '余烬之主 · 炽怒', color: 0xff5a00, patternCycleIndex: 5, hpScaleOverride: 1.5, movementOverride: { far: 360, near: 260, speed: 10 } },
      { variantName: '余烬之主 · 灰烬', color: 0xb44dff, patternCycleIndex: 2 },
    ],
  },
];

function bossGlow(hex: number, scale: number): THREE.Sprite {
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: getGlowTex(), color: neon(hex, 1.3),
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  glow.scale.setScalar(scale);
  return glow;
}

function subGroup(parts: THREE.BufferGeometry[], mats: ShipMats, edgeAngle = 15): THREE.Group {
  const g = new THREE.Group();
  const { fill, edge } = buildHull(parts, edgeAngle);
  g.add(new THREE.Mesh(fill, mats.fill), new THREE.LineSegments(edge, mats.line));
  return g;
}

// kind 0: ring dreadnought (spiral barrages)
function buildBossDreadnought(): THREE.Group {
  const hex = BOSS_KINDS[0].color;
  const group = new THREE.Group();
  const coreMats = makeMats(hex, 0x180205, 2.2);
  const ringMats = makeMats(0xffffff, 0x101018, 1.6);

  const core = subGroup([
    T(new THREE.OctahedronGeometry(7, 1)),
    T(new THREE.OctahedronGeometry(3.6, 0), [0, 0, 0], [0.6, 0.6, 0]),
  ], coreMats, 12);

  const ringParts = [T(new THREE.TorusGeometry(15, 0.85, 6, 30))];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ringParts.push(T(new THREE.ConeGeometry(1.3, 5.2, 4),
      [Math.cos(a) * 17.2, Math.sin(a) * 17.2, 0], [0, 0, a - HPI]));
  }
  const ring = subGroup(ringParts, ringMats, 18);

  const gyro = subGroup([T(new THREE.TorusGeometry(10, 0.5, 5, 24))], coreMats, 18);
  gyro.rotation.y = HPI;

  const glow = bossGlow(hex, 16);
  group.add(core, ring, gyro, glow);
  group.userData = {
    type: 'boss', radius: 16, glow, pulseObj: core,
    spinners: [{ obj: ring, axis: 'z', speed: 0.5 }, { obj: gyro, axis: 'x', speed: 0.8 }],
    coreLineMat: coreMats.line, coreBase: coreMats.line.color.clone(),
  };
  return group;
}

// kind 1: triple rotating claw hunter (shotgun bursts + homing missiles)
function buildBossAnnihilator(): THREE.Group {
  const hex = BOSS_KINDS[1].color;
  const group = new THREE.Group();
  const coreMats = makeMats(hex, 0x180a02, 2.2);
  const armMats = makeMats(0xffe0a0, 0x14100a, 1.6);

  const core = subGroup([
    T(new THREE.OctahedronGeometry(4.5, 0), [0, 0, 0], [0, 0, 0], [1, 1, 1.6]),
    T(new THREE.ConeGeometry(1.2, 7, 6), [0, 0, -7], [-HPI, 0, 0]),
    T(new THREE.TorusGeometry(6, 0.4, 5, 20)),
  ], coreMats, 12);

  const clawParts = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const x = Math.cos(a) * 8.5, y = Math.sin(a) * 8.5;
    clawParts.push(T(new THREE.BoxGeometry(1.0, 1.0, 7), [x, y, 0.8], [0, 0, a]));
    clawParts.push(T(new THREE.ConeGeometry(1.5, 4.5, 4), [x, y, -3.6], [-HPI, 0, a]));
    clawParts.push(T(new THREE.BoxGeometry(0.5, 3.8, 0.5), [x * 0.55, y * 0.55, 1.4], [0, 0, a + HPI]));
  }
  const claws = subGroup(clawParts, armMats, 18);

  const glow = bossGlow(hex, 14);
  group.add(core, claws, glow);
  group.userData = {
    type: 'boss', radius: 13, glow, pulseObj: core,
    spinners: [{ obj: claws, axis: 'z', speed: 0.9 }],
    coreLineMat: coreMats.line, coreBase: coreMats.line.color.clone(),
  };
  return group;
}

// kind 2: hive carrier (radial pulses + drone broods)
function buildBossHive(): THREE.Group {
  const hex = BOSS_KINDS[2].color;
  const group = new THREE.Group();
  const coreMats = makeMats(hex, 0x16021a, 2.2);
  const podMats = makeMats(0xe080ff, 0x120216, 1.6);

  const core = subGroup([
    T(new THREE.CylinderGeometry(5.5, 5.5, 7, 6), [0, 0, 0], [HPI, 0, 0]),
    T(new THREE.ConeGeometry(2.2, 5.5, 6), [0, 5.8, 0]),
    T(new THREE.ConeGeometry(2.2, 5.5, 6), [0, -5.8, 0], [Math.PI, 0, 0]),
    T(new THREE.OctahedronGeometry(2.6, 0), [0, 0, -4.2]),
  ], coreMats, 12);

  const podParts = [T(new THREE.TorusGeometry(11.5, 0.4, 4, 26), [0, 0, 0], [HPI, 0, 0])];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    podParts.push(T(new THREE.OctahedronGeometry(1.7, 0),
      [Math.cos(a) * 11.5, 0, Math.sin(a) * 11.5], [0, -a, 0], [1, 1.4, 1]));
  }
  const pods = subGroup(podParts, podMats, 14);

  const gyro = subGroup([T(new THREE.TorusGeometry(8, 0.4, 5, 22))], coreMats, 18);

  const glow = bossGlow(hex, 18);
  group.add(core, pods, gyro, glow);
  group.userData = {
    type: 'boss', radius: 17, glow, pulseObj: core,
    spinners: [{ obj: pods, axis: 'y', speed: 0.6 }, { obj: gyro, axis: 'z', speed: -0.5 }],
    coreLineMat: coreMats.line, coreBase: coreMats.line.color.clone(),
  };
  return group;
}

// kind 3: prism fortress (aimed volleys + shotgun sweeps)
function buildBossPrism(): THREE.Group {
  const hex = BOSS_KINDS[3].color;
  const group = new THREE.Group();
  const coreMats = makeMats(hex, 0x101828, 2.2);
  const shardMats = makeMats(0x9fe8ff, 0x0a1018, 1.6);

  const core = subGroup([
    T(new THREE.IcosahedronGeometry(6, 0), [0, 0, 0], [0.5, 0.5, 0]),
    T(new THREE.OctahedronGeometry(3, 0), [0, 0, 0], [0, 0, 0], [1, 1, 1.8]),
  ], coreMats, 12);

  const shardParts = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    shardParts.push(T(new THREE.ConeGeometry(1.1, 6, 4),
      [Math.cos(a) * 9.5, Math.sin(a) * 9.5, 0], [0, 0, a - HPI]));
  }
  const shards = subGroup(shardParts, shardMats, 16);
  const halo = subGroup([T(new THREE.TorusGeometry(11, 0.45, 5, 26))], coreMats, 18);

  const glow = bossGlow(hex, 16);
  group.add(core, shards, halo, glow);
  group.userData = {
    type: 'boss', radius: 15, glow, pulseObj: core,
    spinners: [{ obj: shards, axis: 'z', speed: 0.7 }, { obj: halo, axis: 'x', speed: -0.6 }],
    coreLineMat: coreMats.line, coreBase: coreMats.line.color.clone(),
  };
  return group;
}

// kind 4: void falcon (radial pulses + spiral arms)
function buildBossFalcon(): THREE.Group {
  const hex = BOSS_KINDS[4].color;
  const group = new THREE.Group();
  const coreMats = makeMats(hex, 0x1a0820, 2.2);
  const wingMats = makeMats(0xff9ec6, 0x140a14, 1.6);

  const core = subGroup([
    T(new THREE.OctahedronGeometry(4.5, 0), [0, 0, 0], [0, 0, 0], [1.2, 0.7, 1.2]),
    T(new THREE.ConeGeometry(1.4, 6, 6), [0, 0, -6.5], [-HPI, 0, 0]),
  ], coreMats, 12);

  const wingParts = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    wingParts.push(T(new THREE.BoxGeometry(2.4, 0.5, 7),
      [Math.cos(a) * 8, Math.sin(a) * 8, 0], [0, 0, a], [1, 1, 1]));
  }
  const wings = subGroup(wingParts, wingMats, 14);
  const ring = subGroup([T(new THREE.TorusGeometry(9.5, 0.4, 5, 24))], coreMats, 18);

  const glow = bossGlow(hex, 16);
  group.add(core, wings, ring, glow);
  group.userData = {
    type: 'boss', radius: 16, glow, pulseObj: core,
    spinners: [{ obj: wings, axis: 'z', speed: 0.55 }, { obj: ring, axis: 'y', speed: 0.9 }],
    coreLineMat: coreMats.line, coreBase: coreMats.line.color.clone(),
  };
  return group;
}

// kind 5: forge tyrant (homing missiles + drone broods, heaviest)
function buildBossForge(): THREE.Group {
  const hex = BOSS_KINDS[5].color;
  const group = new THREE.Group();
  const coreMats = makeMats(hex, 0x180a02, 2.2);
  const forgeMats = makeMats(0xffc060, 0x140a04, 1.6);

  const core = subGroup([
    T(new THREE.DodecahedronGeometry(6.5, 0)),
    T(new THREE.CylinderGeometry(2.4, 2.4, 7, 8), [0, 0, 0], [HPI, 0, 0]),
    T(new THREE.ConeGeometry(2, 5, 6), [0, 0, -6.5], [-HPI, 0, 0]),
  ], coreMats, 12);

  const forgeParts = [T(new THREE.TorusGeometry(12, 0.6, 5, 28))];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    forgeParts.push(T(new THREE.OctahedronGeometry(1.6, 0),
      [Math.cos(a) * 12.5, Math.sin(a) * 12.5, 0], [0, -a, 0], [1, 1.5, 1]));
  }
  const forge = subGroup(forgeParts, forgeMats, 14);

  const glow = bossGlow(hex, 19);
  group.add(core, forge, glow);
  group.userData = {
    type: 'boss', radius: 18, glow, pulseObj: core,
    spinners: [{ obj: forge, axis: 'z', speed: 0.5 }],
    coreLineMat: coreMats.line, coreBase: coreMats.line.color.clone(),
  };
  return group;
}

const BOSS_BUILDERS: Array<() => THREE.Group> = [
  buildBossDreadnought, buildBossAnnihilator, buildBossHive,
  buildBossPrism, buildBossFalcon, buildBossForge,
];

export function createBoss(kind = 0): THREE.Group {
  return BOSS_BUILDERS[kind % BOSS_BUILDERS.length]();
}

/* ---------------- missiles & powerups ---------------- */

interface MissileAssets {
  fill: THREE.BufferGeometry;
  edge: THREE.BufferGeometry;
  mats: ShipMats;
}

let missileAssets: MissileAssets | null = null;
export function createMissileMesh(): THREE.Group {
  if (!missileAssets) {
    const { fill, edge } = buildHull([
      T(new THREE.ConeGeometry(0.28, 1.0, 5), [0, 0, -0.8], [-HPI, 0, 0]),
      T(new THREE.CylinderGeometry(0.26, 0.3, 1.3, 5), [0, 0, 0.25], [-HPI, 0, 0]),
    ]);
    missileAssets = { fill, edge, mats: makeMats(0xffa030, 0x140a02, 2.2) };
  }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(missileAssets.fill, missileAssets.mats.fill),
    new THREE.LineSegments(missileAssets.edge, missileAssets.mats.line));
  return g;
}

export const POWERUP_DEFS: Record<string, { color: number; label: string }> = {
  H: { color: 0x3cff7b, label: '结构修复' },
  S: { color: 0x40c8ff, label: '护盾充能' },
  W: { color: 0x00f6ff, label: '火力升级' },
  M: { color: 0xffa030, label: '导弹补给' },
};

interface PowerupAssets {
  fill: THREE.BufferGeometry;
  edge: THREE.BufferGeometry;
  mats: ShipMats;
  engMat: THREE.SpriteMaterial;
}

const puCache: Record<string, PowerupAssets> = {};
function getPowerupAssets(type: string): PowerupAssets {
  if (puCache[type]) return puCache[type];
  let parts: THREE.BufferGeometry[];
  if (type === 'H') {
    parts = [
      T(new THREE.BoxGeometry(1.5, 0.5, 0.5)),
      T(new THREE.BoxGeometry(0.5, 1.5, 0.5)),
    ];
  } else if (type === 'S') {
    parts = [T(new THREE.IcosahedronGeometry(0.85, 0))];
  } else if (type === 'W') {
    parts = [
      T(new THREE.TetrahedronGeometry(0.9), [0, 0, 0], [0, 0, 0]),
      T(new THREE.TetrahedronGeometry(0.9), [0, 0, 0], [Math.PI, 0, Math.PI / 3]),
    ];
  } else {
    parts = [
      T(new THREE.ConeGeometry(0.42, 1.2, 5), [0, 0.45, 0]),
      T(new THREE.CylinderGeometry(0.3, 0.34, 0.9, 5), [0, -0.5, 0]),
    ];
  }
  const { fill, edge } = buildHull(parts, 10);
  const def = POWERUP_DEFS[type];
  const mats = makeMats(def.color, 0x020a08, 2.2);
  const engMat = new THREE.SpriteMaterial({
    map: getGlowTex(),
    color: neon(def.color, 0.9),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  puCache[type] = { fill, edge, mats, engMat };
  return puCache[type];
}

export function createPowerup(type: string): THREE.Group {
  const a = getPowerupAssets(type);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(a.fill, a.mats.fill), new THREE.LineSegments(a.edge, a.mats.line));
  const s = new THREE.Sprite(a.engMat);
  s.scale.setScalar(4.2);
  g.add(s);
  g.userData = { type, radius: 1.2 };
  return g;
}
