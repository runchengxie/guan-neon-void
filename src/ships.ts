import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COMPANION_MODE_SPECS } from './companion-modes.js';
import type { PortraitMap, ShipModel } from './types/entities.js';
import type { CompanionMode } from './types/settings.js';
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

interface SkinDef {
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
  // 原创系列名与谱系说明（虚构厂商「流光动力」，不借用任何现实产品名）。
  series: string;
  lineage: string;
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
    T(new THREE.ConeGeometry(0.72, 1.8, 4), [0, 0, -2.9], [-HPI, Math.PI / 4, 0]),        // nose wedge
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
    series: '流光·游隼系列',
    lineage: '流光动力首款多用途战机，由游隼验证机改良，主打灵活全能。',
    build: buildInterceptor,
    persona: {
      captain: '林夜',
      portrait: {
        neutral: '/avatars/linye-neutral.webp',
        smile: '/avatars/linye-smile.webp',
        serious: '/avatars/linye-serious.webp',
        battle: '/avatars/linye-battle.webp',
      },
      quips: ['疾风过境，不留痕迹。', '机动就是我们最好的装甲。'],
    },
  },
  {
    id: 'striker',
    name: '重锤',
    desc: '重装 · 强袭炮艇',
    series: '流光·巨锤系列',
    lineage: '流光动力重装线，沿用巨锤炮艇装甲框架，火力与承压并重。',
    build: buildStriker,
    persona: {
      captain: '雷瑾',
      portrait: {
        neutral: '/avatars/leijun-neutral.webp',
        smile: '/avatars/leijun-smile.webp',
        serious: '/avatars/leijun-serious.webp',
        battle: '/avatars/leijun-battle.webp',
      },
      quips: ['重锤落处，阵地易主。', '扛得住，才打得穿。'],
    },
  },
  {
    id: 'phantom',
    name: '幻影',
    desc: '高速 · 隐身轻锐',
    series: '流光·夜枭系列',
    lineage: '流光动力隐身轻锐，夜枭计划产物，以高速与低可探测见长。',
    build: buildPhantom,
    persona: {
      captain: '霜',
      portrait: {
        neutral: '/avatars/shuang-neutral.webp',
        smile: '/avatars/shuang-smile.webp',
        serious: '/avatars/shuang-serious.webp',
        battle: '/avatars/shuang-battle.webp',
      },
      quips: ['你看不见我，却已经输了。', '隐身，是主动挑选战场。'],
    },
  },
];

const playerCache: Record<string, PlayerShipAssets> = {};

// Bake two soft lights into the cached hull once. Only the preview material
// reads these colors. Flight keeps its original silhouette and draw count.
function shadeHull(geometry: THREE.BufferGeometry) {
  const normals = geometry.getAttribute('normal');
  const colors = new THREE.BufferAttribute(new Uint8Array(normals.count * 3), 3, true);
  for (let i = 0; i < normals.count; i++) {
    const x = normals.getX(i), y = normals.getY(i), z = normals.getZ(i);
    const key = Math.max(0, 0.44 * x + 0.8 * y - 0.4 * z);
    const rim = Math.max(0, -0.8 * x + 0.32 * y + 0.5 * z);
    colors.setXYZ(i, 0.06 + 0.84 * key + 0.32 * rim, 0.08 + 0.76 * key + 0.14 * rim,
      0.16 + 0.62 * key + 0.6 * rim);
  }
  geometry.setAttribute('color', colors);
}

export function setShipPreview(model: ShipModel, enabled: boolean) {
  const hull: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> = model.userData.hull;
  const material = hull.material;
  if (material.vertexColors === enabled) return;
  if (enabled && !hull.geometry.hasAttribute('color')) shadeHull(hull.geometry);
  material.color.setHex(model.userData.skinHex).multiplyScalar(enabled ? 0.29 : 0.05);
  if (enabled) material.color.addScalar(0.14);
  material.vertexColors = enabled;
  material.needsUpdate = true;
}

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
  const hull = new THREE.Mesh(a.fill, fillMat);
  group.add(hull, new THREE.LineSegments(a.edge, lineMat));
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
    type: 'player', radius: a.radius, engines, lineMat, hull, skinHex,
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

const companionAssets: Partial<Record<CompanionMode, PlayerShipAssets>> = {};

function buildAssaultCompanion(): PlayerShipAssets {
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

function buildRepairCompanion(): PlayerShipAssets {
  const parts = [
    // A soft central AI core surrounded by an open medical halo.
    T(new THREE.IcosahedronGeometry(0.9, 1), [0, 0, 0], [0, 0, 0], [1.15, 0.62, 1.35]),
    T(new THREE.TorusGeometry(1.35, 0.1, 6, 24), [0, 0.05, 0.2], [HPI, 0, 0]),
    T(new THREE.TorusGeometry(0.82, 0.07, 5, 18), [0, 0.05, -0.75]),
    T(new THREE.ConeGeometry(0.26, 1.2, 8), [0, 0, -1.5], [-HPI, 0, 0]),
    // Six petal panels read as a floating healing flower instead of a fighter.
    T(new THREE.BoxGeometry(1.7, 0.07, 0.62), [1.45, 0.08, 0.2], [0, -0.38, 0.08]),
    T(new THREE.BoxGeometry(1.7, 0.07, 0.62), [-1.45, 0.08, 0.2], [0, 0.38, -0.08]),
    T(new THREE.BoxGeometry(1.25, 0.06, 0.5), [1.05, 0.5, 0.85], [0.18, -0.62, 0.18]),
    T(new THREE.BoxGeometry(1.25, 0.06, 0.5), [-1.05, 0.5, 0.85], [0.18, 0.62, -0.18]),
    T(new THREE.BoxGeometry(1.05, 0.06, 0.45), [0.65, -0.44, 1.15], [-0.16, -0.38, 0.08]),
    T(new THREE.BoxGeometry(1.05, 0.06, 0.45), [-0.65, -0.44, 1.15], [-0.16, 0.38, -0.08]),
    T(new THREE.OctahedronGeometry(0.3, 0), [1.8, 0.1, 0.25], [0, 0, 0], [1, 0.45, 1.2]),
    T(new THREE.OctahedronGeometry(0.3, 0), [-1.8, 0.1, 0.25], [0, 0, 0], [1, 0.45, 1.2]),
  ];
  return {
    ...buildHull(parts),
    radius: 2.4,
    mounts: [new THREE.Vector3(1.45, 0, -0.15), new THREE.Vector3(-1.45, 0, -0.15)],
    engines: [
      new THREE.Vector3(0, 0, 1.75),
      new THREE.Vector3(1.35, 0.08, 1.25),
      new THREE.Vector3(-1.35, 0.08, 1.25),
    ],
    engineScale: 0.95,
  };
}

function buildSalvageCompanion(): PlayerShipAssets {
  const parts = [
    // Compact asymmetric collector core with twin magnetic grabber arms.
    T(new THREE.OctahedronGeometry(0.9, 0), [0, 0, 0.12], [0, 0, 0.16], [1.25, 0.65, 1.45]),
    T(new THREE.BoxGeometry(1.3, 0.7, 1.55), [0.75, 0, 0.45], [0, 0.12, 0.08]),
    T(new THREE.ConeGeometry(0.3, 1.2, 6), [0, 0, -1.5], [-HPI, 0, 0]),
    // Cat-ear signal vanes make the silhouette playful while remaining robotic.
    T(new THREE.ConeGeometry(0.24, 1, 4), [0.62, 0.58, -0.32], [0.1, 0, -0.16]),
    T(new THREE.ConeGeometry(0.24, 1, 4), [-0.62, 0.58, -0.32], [0.1, 0, 0.16]),
    // Left magnetic claw.
    T(new THREE.BoxGeometry(1.8, 0.12, 0.38), [-1.55, 0, 0.25], [0, 0.42, -0.08]),
    T(new THREE.BoxGeometry(0.42, 0.18, 1.15), [-2.3, 0, -0.2], [0, -0.22, 0]),
    T(new THREE.ConeGeometry(0.24, 0.85, 5), [-2.52, 0, -0.92], [-HPI, 0, -0.3]),
    T(new THREE.ConeGeometry(0.24, 0.85, 5), [-1.95, 0, -0.92], [-HPI, 0, 0.3]),
    // Right cargo rack and return arm.
    T(new THREE.BoxGeometry(1.45, 0.14, 0.42), [1.7, 0, 0.35], [0, -0.34, 0.08]),
    T(new THREE.DodecahedronGeometry(0.45, 0), [2.25, 0, 0.68], [0, 0, 0], [1.1, 0.7, 1.2]),
    T(new THREE.DodecahedronGeometry(0.38, 0), [1.8, 0.22, 1.2], [0, 0, 0], [1.1, 0.7, 1.2]),
    T(new THREE.TorusGeometry(1.05, 0.08, 5, 20), [0, 0, 1.15], [HPI, 0, 0]),
  ];
  return {
    ...buildHull(parts),
    radius: 2.6,
    mounts: [new THREE.Vector3(1.65, -0.05, -0.15), new THREE.Vector3(-1.65, -0.05, -0.15)],
    engines: [
      new THREE.Vector3(0.35, 0, 1.9),
      new THREE.Vector3(1.8, 0, 1.45),
      new THREE.Vector3(-1.65, 0, 1.35),
    ],
    engineScale: 1.0,
  };
}

function getCompanionAssets(mode: CompanionMode): PlayerShipAssets {
  if (!companionAssets[mode]) {
    companionAssets[mode] = mode === 'repair'
      ? buildRepairCompanion()
      : mode === 'salvage'
        ? buildSalvageCompanion()
        : buildAssaultCompanion();
  }
  return companionAssets[mode]!;
}

export function createCompanionShip(
  mode: CompanionMode = 'assault',
  skinHex = COMPANION_MODE_SPECS[mode].color,
  pilotPersona = COMPANION_MODE_SPECS[mode].persona,
): ShipModel {
  const a = getCompanionAssets(mode);
  const spec = COMPANION_MODE_SPECS[mode];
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
    color: neon(spec.accent, 2.5),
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
    type: 'companion',
    autonomous: true,
    mode,
    chassis: `${mode}-ai-incarnation`,
    pilotPersona,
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
    name: '潮甲堡垒 · 马蹄蟹',
    color: 0xff2040,
    persona: '青蛙提督 · 诺娃',
    portrait: {
      neutral: '/avatars/nova-neutral.webp',
      smile: '/avatars/nova-smile.webp',
      serious: '/avatars/nova-serious.webp',
      battle: '/avatars/nova-battle.webp',
    },
    mood: 'serious',
    intro: '呱。这里归我管。别笑，这艘马蹄蟹堡垒有正规通行证——你没有。',
    variants: [
      { variantName: '潮甲堡垒 · 标准', color: 0xff2040, patternCycleIndex: 0 },
      { variantName: '潮甲堡垒 · 炽壳', color: 0xff5a00, patternCycleIndex: 0, hpScaleOverride: 1.2, movementOverride: { far: 260, near: 175, speed: 13 } },
      { variantName: '潮甲堡垒 · 霜壳', color: 0x40c8ff, patternCycleIndex: 1, movementOverride: { far: 300, near: 200, speed: 12 } },
    ],
  },
  {
    name: '雁阵截击 · 长翼游侠',
    color: 0xff6020,
    persona: '鸭子游侠 · 赤喙',
    portrait: {
      neutral: '/avatars/scorpion-neutral.webp',
      smile: '/avatars/scorpion-smile.webp',
      serious: '/avatars/scorpion-serious.webp',
      battle: '/avatars/scorpion-battle.webp',
    },
    mood: 'battle',
    intro: '嘎！这不是鸭子扮大雁，是雁翼截击舰。追上队尾，坐标碎片就归你。',
    variants: [
      { variantName: '长翼游侠 · 标准', color: 0xff6020, patternCycleIndex: 1 },
      { variantName: '长翼游侠 · 疾迁', color: 0xffd042, patternCycleIndex: 1, hpScaleOverride: 0.75, movementOverride: { far: 200, near: 120, speed: 22 } },
      { variantName: '长翼游侠 · 夜雁', color: 0x9d4dff, patternCycleIndex: 2 },
    ],
  },
  {
    name: '星丝水母 · 孵化母舰',
    color: 0xff20a0,
    persona: '珠颈斑鸠 · 织梦',
    portrait: {
      neutral: '/avatars/weaver-neutral.webp',
      smile: '/avatars/weaver-smile.webp',
      serious: '/avatars/weaver-serious.webp',
      battle: '/avatars/weaver-battle.webp',
    },
    mood: 'serious',
    intro: '咕咕。我的水母母舰只是看着柔软，触须里可全是星丝。想过去就飞稳一点。',
    variants: [
      { variantName: '星丝水母 · 标准', color: 0xff20a0, patternCycleIndex: 2 },
      { variantName: '星丝水母 · 重巢', color: 0xff3860, patternCycleIndex: 2, hpScaleOverride: 1.4, movementOverride: { far: 350, near: 250, speed: 7 } },
      { variantName: '星丝水母 · 静渊', color: 0x3cff7b, patternCycleIndex: 0 },
    ],
  },
  {
    name: '银鳍突击 · 金枪鱼',
    color: 0x40c8ff,
    persona: '雪兔执政 · 霜辉',
    portrait: {
      neutral: '/avatars/rabbit-neutral.webp',
      smile: '/avatars/rabbit-smile.webp',
      serious: '/avatars/rabbit-serious.webp',
      battle: '/avatars/rabbit-battle.webp',
    },
    mood: 'serious',
    intro: '耳朵负责提早听见挑战，金枪鱼舰负责直线抵达。航标在背鳍上，追得到就拿。',
    variants: [
      { variantName: '银鳍突击 · 标准', color: 0x40c8ff, patternCycleIndex: 3 },
      { variantName: '银鳍突击 · 超空泡', color: 0x80f0ff, patternCycleIndex: 3, hpScaleOverride: 1.25, movementOverride: { far: 280, near: 180, speed: 15 } },
      { variantName: '银鳍突击 · 寒流', color: 0x9d4dff, patternCycleIndex: 4 },
    ],
  },
  {
    name: '镜盾翻车鱼 · 残翼电台',
    color: 0xff9ec6,
    persona: '鹦鹉信使 · 残羽',
    portrait: {
      neutral: '/avatars/parrot-neutral.webp',
      smile: '/avatars/parrot-smile.webp',
      serious: '/avatars/parrot-serious.webp',
      battle: '/avatars/parrot-battle.webp',
    },
    mood: 'battle',
    intro: '公共频道测试：镜盾很大，转弯很慢，但你还是打不中。再播送一遍——打、不、中。',
    variants: [
      { variantName: '镜盾电台 · 标准', color: 0xff9ec6, patternCycleIndex: 4 },
      { variantName: '镜盾电台 · 短波', color: 0xff5e9a, patternCycleIndex: 4, hpScaleOverride: 0.8, movementOverride: { far: 230, near: 150, speed: 20 } },
      { variantName: '镜盾电台 · 幽环', color: 0x3cff7b, patternCycleIndex: 0 },
    ],
  },
  {
    name: '熔炉鲸歌 · 余烬旗舰',
    color: 0xffa030,
    persona: '烈鬃战马 · 炽核',
    portrait: {
      neutral: '/avatars/horse-neutral.webp',
      smile: '/avatars/horse-smile.webp',
      serious: '/avatars/horse-serious.webp',
      battle: '/avatars/horse-battle.webp',
    },
    mood: 'serious',
    intro: '黑洞吞不掉我的鬃火，鲸歌也会替它震开航道。跟上节拍，才有资格拿最后一枚坐标。',
    variants: [
      { variantName: '熔炉鲸歌 · 标准', color: 0xffa030, patternCycleIndex: 5 },
      { variantName: '熔炉鲸歌 · 炽怒', color: 0xff5a00, patternCycleIndex: 5, hpScaleOverride: 1.5, movementOverride: { far: 360, near: 260, speed: 10 } },
      { variantName: '熔炉鲸歌 · 灰烬', color: 0xb44dff, patternCycleIndex: 2 },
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

// kind 0: horseshoe-crab fortress (armoured spiral barrages)
function buildBossHorseshoeCrab(): THREE.Group {
  const hex = BOSS_KINDS[0].color;
  const group = new THREE.Group();
  const coreMats = makeMats(hex, 0x180205, 2.2);
  const limbMats = makeMats(0xffd0c0, 0x101018, 1.6);

  const core = subGroup([
    // Low domed prosoma: a broad horseshoe shield rather than a generic orb.
    T(new THREE.CylinderGeometry(7.8, 6.6, 1.6, 14), [0, 0.3, -1.5], [0, 0, 0], [1.35, 1, 1.05]),
    T(new THREE.SphereGeometry(7, 12, 7), [0, 0, 0], [0, 0, 0], [1.65, 0.46, 1.15]),
    T(new THREE.TorusGeometry(7.2, 0.65, 5, 24), [0, 0, -2.25], [0, 0, 0], [1.35, 0.62, 1]),
    T(new THREE.OctahedronGeometry(2.6, 0), [0, -2.4, -2.2], [0.2, 0, 0], [1.5, 0.65, 1.2]),
    // Segmented opisthosoma narrows into the long telson.
    T(new THREE.CylinderGeometry(5.4, 4.4, 1.2, 10), [0, -0.25, 4.5], [0, 0, 0], [1.2, 1, 0.82]),
    T(new THREE.CylinderGeometry(4.4, 2.4, 1.1, 9), [0, -0.2, 7.1], [0, 0, 0], [1.05, 1, 0.72]),
  ], coreMats, 12);

  const limbParts = [
    T(new THREE.ConeGeometry(0.62, 14, 6), [0, 0, 11.5], [HPI, 0, 0], [1, 1, 1]),
    T(new THREE.SphereGeometry(0.62, 6, 4), [3.0, 1.15, -5.3], [0, 0, 0], [1.2, 0.6, 1]),
    T(new THREE.SphereGeometry(0.62, 6, 4), [-3.0, 1.15, -5.3], [0, 0, 0], [1.2, 0.6, 1]),
  ];
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 4; i++) {
      const z = -3.8 + i * 2.7;
      limbParts.push(T(new THREE.BoxGeometry(5.6, 0.38, 0.65),
        [side * (8.1 + i * 0.25), -1.5, z], [0, side * 0.08, side * (0.18 + i * 0.06)]));
      limbParts.push(T(new THREE.ConeGeometry(0.5, 3.8, 5),
        [side * (11.4 + i * 0.25), -1.5, z + 0.25], [0, 0, side * -HPI]));
    }
  }
  const limbs = subGroup(limbParts, limbMats, 18);
  const scanner = subGroup([T(new THREE.TorusGeometry(5.4, 0.36, 5, 22))], limbMats, 18);
  scanner.position.z = -5.3;

  const glow = bossGlow(hex, 17);
  group.add(core, limbs, scanner, glow);
  group.userData = {
    type: 'boss', chassis: 'horseshoe-crab', radius: 17, glow, pulseObj: core,
    spinners: [{ obj: scanner, axis: 'z', speed: 0.65 }],
    coreLineMat: coreMats.line, coreBase: coreMats.line.color.clone(),
  };
  return group;
}

// kind 1: wild-goose interceptor (shotgun wings + homing missiles)
function buildBossWildGoose(): THREE.Group {
  const hex = BOSS_KINDS[1].color;
  const group = new THREE.Group();
  const coreMats = makeMats(hex, 0x180a02, 2.2);
  const wingMats = makeMats(0xffe0a0, 0x14100a, 1.6);

  const core = subGroup([
    T(new THREE.SphereGeometry(4.2, 10, 6), [0, 0, 0.5], [0, 0, 0], [0.7, 0.52, 1.75]),
    // Two offset neck sections form a readable goose S-curve.
    T(new THREE.CylinderGeometry(1.1, 1.45, 4.8, 7), [0, 0.75, -4.8], [-HPI, 0.18, 0]),
    T(new THREE.CylinderGeometry(0.82, 1.08, 4.5, 7), [0.72, 1.75, -8.1], [-HPI, -0.28, 0]),
    T(new THREE.SphereGeometry(1.75, 8, 6), [0.1, 2.35, -10.4], [0, 0, 0], [1, 0.78, 1.2]),
    T(new THREE.ConeGeometry(0.72, 3.6, 5), [0.1, 2.25, -12.8], [-HPI, 0, 0]),
  ], coreMats, 12);

  const wingParts = [];
  for (let side = -1; side <= 1; side += 2) {
    wingParts.push(T(new THREE.BoxGeometry(11.5, 0.42, 3.4),
      [side * 6.1, 0.2, 1.4], [0.06, side * -0.42, side * 0.08]));
    wingParts.push(T(new THREE.BoxGeometry(8.5, 0.34, 2.4),
      [side * 13.5, -0.15, 4.8], [0.08, side * -0.68, side * 0.06]));
    wingParts.push(T(new THREE.ConeGeometry(0.8, 4.2, 5),
      [side * 17.2, -0.2, 7.0], [HPI, 0, side * 0.3]));
    // Layered primary feathers break the box-wing silhouette into a bird fan.
    for (let feather = 0; feather < 3; feather++) {
      wingParts.push(T(new THREE.ConeGeometry(0.52, 5.5 - feather * 0.65, 4),
        [side * (11.6 + feather * 2.3), -0.35, 4.2 + feather * 1.35],
        [0, 0, side * -HPI], [1, 0.72, 1]));
    }
  }
  wingParts.push(
    T(new THREE.BoxGeometry(3.5, 0.35, 4.5), [2.0, 0, 7.3], [0, -0.32, 0]),
    T(new THREE.BoxGeometry(3.5, 0.35, 4.5), [-2.0, 0, 7.3], [0, 0.32, 0]),
    T(new THREE.SphereGeometry(0.34, 6, 4), [1.15, 2.55, -11.05]),
    T(new THREE.SphereGeometry(0.34, 6, 4), [-0.95, 2.55, -11.05]),
  );
  const wings = subGroup(wingParts, wingMats, 18);
  const beacon = subGroup([T(new THREE.TorusGeometry(3.2, 0.28, 5, 20), [0, 0, -1.5])], wingMats, 18);

  const glow = bossGlow(hex, 16);
  group.add(core, wings, beacon, glow);
  group.userData = {
    type: 'boss', chassis: 'wild-goose', radius: 16, glow, pulseObj: core,
    spinners: [{ obj: beacon, axis: 'z', speed: 1.15 }],
    coreLineMat: coreMats.line, coreBase: coreMats.line.color.clone(),
  };
  return group;
}

// kind 2: jellyfish carrier (radial pulses + drone broods)
function buildBossJellyfish(): THREE.Group {
  const hex = BOSS_KINDS[2].color;
  const group = new THREE.Group();
  const coreMats = makeMats(hex, 0x16021a, 2.2);
  const tendrilMats = makeMats(0xe080ff, 0x120216, 1.6);

  const core = subGroup([
    T(new THREE.SphereGeometry(7, 12, 7), [0, 0, -2.2], [0, 0, 0], [1.35, 1.15, 0.72]),
    T(new THREE.TorusGeometry(8.6, 0.55, 6, 28), [0, 0, 0]),
    T(new THREE.IcosahedronGeometry(2.8, 0), [0, 0, -5.6], [0, 0, 0], [1, 1, 0.7]),
  ], coreMats, 12);

  const tendrilParts = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * 6.3;
    const y = Math.sin(a) * 6.3;
    const length = 10 + (i % 3) * 2.3;
    tendrilParts.push(T(new THREE.CylinderGeometry(0.25, 0.55, length, 5),
      [x, y, 4.5 + length * 0.35], [HPI, 0, 0]));
    tendrilParts.push(T(new THREE.OctahedronGeometry(1.05, 0),
      [x, y, 2.3], [0, -a, 0], [0.8, 0.8, 1.35]));
    // Scalloped bell skirt makes the rim organic from every view angle.
    tendrilParts.push(T(new THREE.SphereGeometry(1.25, 7, 4),
      [Math.cos(a) * 7.5, Math.sin(a) * 7.5, 0.8], [0, 0, 0], [1.35, 0.8, 0.65]));
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    tendrilParts.push(T(new THREE.CylinderGeometry(0.35, 0.72, 8.5, 5),
      [Math.cos(a) * 2.6, Math.sin(a) * 2.6, 6.4], [HPI, 0, 0]));
  }
  const tendrils = subGroup(tendrilParts, tendrilMats, 14);
  const pulseRing = subGroup([T(new THREE.TorusGeometry(11.2, 0.35, 5, 28))], tendrilMats, 18);

  const glow = bossGlow(hex, 18);
  group.add(core, tendrils, pulseRing, glow);
  group.userData = {
    type: 'boss', chassis: 'jellyfish', radius: 18, glow, pulseObj: core,
    spinners: [{ obj: tendrils, axis: 'z', speed: 0.22 }, { obj: pulseRing, axis: 'z', speed: -0.55 }],
    coreLineMat: coreMats.line, coreBase: coreMats.line.color.clone(),
  };
  return group;
}

// kind 3: tuna assault ship (aimed volleys + shotgun sweeps)
function buildBossTuna(): THREE.Group {
  const hex = BOSS_KINDS[3].color;
  const group = new THREE.Group();
  const coreMats = makeMats(hex, 0x101828, 2.2);
  const finMats = makeMats(0x9fe8ff, 0x0a1018, 1.6);

  const core = subGroup([
    T(new THREE.SphereGeometry(5.2, 12, 7), [0, 0, 0], [0, 0, 0], [1.08, 0.66, 2.15]),
    T(new THREE.ConeGeometry(2.5, 6, 8), [0, 0, -12.2], [-HPI, 0, 0], [1, 0.7, 1]),
    T(new THREE.TorusGeometry(3.4, 0.34, 5, 20), [0, 0, -5.8]),
  ], coreMats, 12);

  const finParts = [
    T(new THREE.ConeGeometry(1.8, 7.8, 4), [0, 5.3, 1.4], [0, 0, Math.PI], [0.8, 1, 1.2]),
    T(new THREE.ConeGeometry(1.5, 6.2, 4), [0, -4.5, 2.8], [0, 0, 0], [0.8, 1, 1]),
    T(new THREE.BoxGeometry(8.5, 0.32, 3.0), [0, -0.2, 1.2], [0, 0, 0.05]),
    T(new THREE.BoxGeometry(5.5, 0.4, 5.0), [3.1, 0, 10.7], [0, -0.55, 0.1]),
    T(new THREE.BoxGeometry(5.5, 0.4, 5.0), [-3.1, 0, 10.7], [0, 0.55, -0.1]),
    // Pectoral fins and a deep forked tail identify a fast pelagic tuna.
    T(new THREE.ConeGeometry(1.15, 6.4, 4), [4.4, -0.3, -0.5], [0, 0, -HPI]),
    T(new THREE.ConeGeometry(1.15, 6.4, 4), [-4.4, -0.3, -0.5], [0, 0, HPI]),
    T(new THREE.ConeGeometry(1.55, 7.2, 4), [4.0, 0, 13.8], [0, 0, -HPI]),
    T(new THREE.ConeGeometry(1.55, 7.2, 4), [-4.0, 0, 13.8], [0, 0, HPI]),
    T(new THREE.SphereGeometry(0.4, 6, 4), [3.7, 1.2, -7.4]),
    T(new THREE.SphereGeometry(0.4, 6, 4), [-3.7, 1.2, -7.4]),
  ];
  const fins = subGroup(finParts, finMats, 16);
  const flowRing = subGroup([T(new THREE.TorusGeometry(6.7, 0.28, 5, 24), [0, 0, 5.4])], finMats, 18);

  const glow = bossGlow(hex, 16);
  const silhouette = new THREE.Group();
  silhouette.rotation.y = 0.5;
  silhouette.add(core, fins, flowRing);
  group.add(silhouette, glow);
  group.userData = {
    type: 'boss', chassis: 'tuna', radius: 16, glow, pulseObj: core,
    silhouette,
    spinners: [{ obj: flowRing, axis: 'z', speed: 1.25 }],
    coreLineMat: coreMats.line, coreBase: coreMats.line.color.clone(),
  };
  return group;
}

// kind 4: sunfish mirror ship (radial pulses + reflected spirals)
function buildBossSunfish(): THREE.Group {
  const hex = BOSS_KINDS[4].color;
  const group = new THREE.Group();
  const coreMats = makeMats(hex, 0x1a0820, 2.2);
  const finMats = makeMats(0xffd0e6, 0x140a14, 1.6);

  const core = subGroup([
    T(new THREE.SphereGeometry(6.5, 12, 8), [0, 0, 0], [0, 0, 0], [1.45, 1.28, 0.5]),
    T(new THREE.OctahedronGeometry(2.1, 0), [0, 0, -4.2], [0, 0, 0], [1.2, 1, 0.7]),
    T(new THREE.TorusGeometry(7.2, 0.5, 6, 28), [0, 0, -2.5], [0, 0, 0], [1.15, 1, 1]),
  ], coreMats, 12);

  const finParts = [
    T(new THREE.ConeGeometry(2.3, 8.4, 5), [0, 9.4, 0.8], [0, 0, Math.PI]),
    T(new THREE.ConeGeometry(2.3, 8.4, 5), [0, -9.4, 0.8]),
    T(new THREE.BoxGeometry(4.2, 2.4, 0.5), [0, 0, 7.2], [0, 0, 0], [1, 1.35, 1]),
    T(new THREE.BoxGeometry(3.6, 0.35, 3.4), [6.4, 0, 1.8], [0, -0.55, 0]),
    T(new THREE.BoxGeometry(3.6, 0.35, 3.4), [-6.4, 0, 1.8], [0, 0.55, 0]),
    // Sunfish landmarks: tiny mouth/pectoral fins and a blunt scalloped tail.
    T(new THREE.ConeGeometry(0.72, 2.4, 5), [0, 0, -5.6], [-HPI, 0, 0]),
    T(new THREE.ConeGeometry(0.7, 3.2, 4), [5.5, 0, -0.2], [0, 0, -HPI]),
    T(new THREE.ConeGeometry(0.7, 3.2, 4), [-5.5, 0, -0.2], [0, 0, HPI]),
    T(new THREE.SphereGeometry(1.3, 7, 5), [0, 2.8, 6.9], [0, 0, 0], [1.2, 1, 0.55]),
    T(new THREE.SphereGeometry(1.3, 7, 5), [0, 0, 7.5], [0, 0, 0], [1.2, 1, 0.55]),
    T(new THREE.SphereGeometry(1.3, 7, 5), [0, -2.8, 6.9], [0, 0, 0], [1.2, 1, 0.55]),
    T(new THREE.SphereGeometry(0.42, 6, 4), [4.5, 1.7, -3.4]),
    T(new THREE.SphereGeometry(0.42, 6, 4), [-4.5, 1.7, -3.4]),
  ];
  const fins = subGroup(finParts, finMats, 14);
  const mirrorRing = subGroup([T(new THREE.TorusGeometry(10.4, 0.34, 5, 28), [0, 0, -3.1])], finMats, 18);

  const glow = bossGlow(hex, 17);
  const silhouette = new THREE.Group();
  silhouette.rotation.y = 0.18;
  silhouette.add(core, fins, mirrorRing);
  group.add(silhouette, glow);
  group.userData = {
    type: 'boss', chassis: 'sunfish', radius: 17, glow, pulseObj: core,
    silhouette,
    spinners: [{ obj: mirrorRing, axis: 'z', speed: 0.48 }],
    coreLineMat: coreMats.line, coreBase: coreMats.line.color.clone(),
  };
  return group;
}

// kind 5: forge whale flagship (homing missiles + drone broods, heaviest)
function buildBossWhale(): THREE.Group {
  const hex = BOSS_KINDS[5].color;
  const group = new THREE.Group();
  const coreMats = makeMats(hex, 0x180a02, 2.2);
  const finMats = makeMats(0xffc060, 0x140a04, 1.6);

  const core = subGroup([
    T(new THREE.SphereGeometry(6, 12, 7), [0, 0, 1], [0, 0, 0], [1.2, 0.72, 2.25]),
    T(new THREE.SphereGeometry(5.8, 10, 7), [0, -0.3, -9.5], [0, 0, 0], [1.15, 0.68, 1.0]),
    T(new THREE.TorusGeometry(4.6, 0.48, 6, 24), [0, 0, -6.5]),
    T(new THREE.CylinderGeometry(1.0, 1.6, 4.2, 7), [0, 4.2, -6.2]),
  ], coreMats, 12);

  const finParts = [
    T(new THREE.BoxGeometry(9.5, 0.48, 5.8), [7.0, -1.0, 2.8], [0, -0.52, -0.12]),
    T(new THREE.BoxGeometry(9.5, 0.48, 5.8), [-7.0, -1.0, 2.8], [0, 0.52, 0.12]),
    T(new THREE.BoxGeometry(7.5, 0.5, 5.6), [3.9, 0, 14.3], [0, -0.6, 0.15]),
    T(new THREE.BoxGeometry(7.5, 0.5, 5.6), [-3.9, 0, 14.3], [0, 0.6, -0.15]),
    T(new THREE.ConeGeometry(1.4, 7.2, 5), [0, 6.4, 4.4], [0, 0, Math.PI]),
    // Broad pectorals, dorsal fin and two pointed flukes read as a whale.
    T(new THREE.ConeGeometry(1.6, 8.5, 5), [8.0, -1.1, 1.2], [0, 0, -HPI]),
    T(new THREE.ConeGeometry(1.6, 8.5, 5), [-8.0, -1.1, 1.2], [0, 0, HPI]),
    T(new THREE.ConeGeometry(1.45, 7.8, 4), [4.5, 0, 17.2], [0, 0, -HPI]),
    T(new THREE.ConeGeometry(1.45, 7.8, 4), [-4.5, 0, 17.2], [0, 0, HPI]),
    T(new THREE.SphereGeometry(0.46, 6, 4), [4.2, 1.8, -11.3]),
    T(new THREE.SphereGeometry(0.46, 6, 4), [-4.2, 1.8, -11.3]),
  ];
  const fins = subGroup(finParts, finMats, 14);
  const furnace = subGroup([
    T(new THREE.TorusGeometry(7.7, 0.55, 5, 28), [0, 0, 3.5]),
    T(new THREE.TorusGeometry(6.5, 0.4, 5, 24), [0, 0, 8.2]),
  ], finMats, 18);

  const glow = bossGlow(hex, 20);
  const silhouette = new THREE.Group();
  silhouette.rotation.y = -0.48;
  silhouette.add(core, fins, furnace);
  group.add(silhouette, glow);
  group.userData = {
    type: 'boss', chassis: 'whale', radius: 19, glow, pulseObj: core,
    silhouette,
    spinners: [{ obj: furnace, axis: 'z', speed: 0.42 }],
    coreLineMat: coreMats.line, coreBase: coreMats.line.color.clone(),
  };
  return group;
}

const BOSS_BUILDERS: Array<() => THREE.Group> = [
  buildBossHorseshoeCrab, buildBossWildGoose, buildBossJellyfish,
  buildBossTuna, buildBossSunfish, buildBossWhale,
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
  M: { color: 0xffa030, label: '导弹过载' },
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
