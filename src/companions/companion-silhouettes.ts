import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { neon } from '../core/utils.js';
import type { ShipModel } from '../types/entities.js';
import type { CompanionMode } from '../types/settings.js';
import { COMPANION_MODE_SPECS } from './companion-modes.js';

const HPI = Math.PI / 2;
type Vec3 = readonly [number, number, number];

interface SilhouetteAssets {
  fill: THREE.BufferGeometry;
  edge: THREE.BufferGeometry;
  profile: string;
}

function transform(
  geometry: THREE.BufferGeometry,
  position: Vec3 = [0, 0, 0],
  rotation: Vec3 = [0, 0, 0],
  scale: number | Vec3 = 1,
): THREE.BufferGeometry {
  const scaleVector: Vec3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
  geometry.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(position[0], position[1], position[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rotation[0], rotation[1], rotation[2])),
    new THREE.Vector3(scaleVector[0], scaleVector[1], scaleVector[2]),
  ));
  return geometry;
}

function mergeParts(parts: THREE.BufferGeometry[], profile: string): SilhouetteAssets {
  const fills = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const edges = parts.map((part) => new THREE.EdgesGeometry(part, 16));
  const fill = mergeGeometries(fills);
  const edge = mergeGeometries(edges);
  fills.forEach((part, index) => {
    if (part !== parts[index]) part.dispose();
  });
  parts.forEach((part) => {
    part.dispose();
  });
  edges.forEach((part) => {
    part.dispose();
  });
  if (!fill || !edge) throw new Error(`Failed to build companion silhouette: ${profile}`);
  return { fill, edge, profile };
}

function buildAssaultKit(): SilhouetteAssets {
  return mergeParts([
    // A broad arrowhead with two unmistakable forward cannon lances.
    transform(new THREE.BoxGeometry(3.1, 0.11, 0.72), [2.45, 0, 0.35], [0, -0.48, 0.06]),
    transform(new THREE.BoxGeometry(3.1, 0.11, 0.72), [-2.45, 0, 0.35], [0, 0.48, -0.06]),
    transform(new THREE.CylinderGeometry(0.12, 0.17, 3.4, 6), [2.25, -0.12, -1.7], [-HPI, 0, 0]),
    transform(new THREE.CylinderGeometry(0.12, 0.17, 3.4, 6), [-2.25, -0.12, -1.7], [-HPI, 0, 0]),
    transform(new THREE.ConeGeometry(0.22, 1.15, 6), [2.25, -0.12, -3.95], [-HPI, 0, 0]),
    transform(new THREE.ConeGeometry(0.22, 1.15, 6), [-2.25, -0.12, -3.95], [-HPI, 0, 0]),
    transform(new THREE.BoxGeometry(0.12, 1.8, 1.15), [0, 1.0, 0.85], [0.18, 0, 0]),
    transform(new THREE.BoxGeometry(0.12, 1.15, 0.9), [0, -0.72, 1.0], [-0.18, 0, 0]),
  ], 'wide-spear');
}

function buildRepairKit(): SilhouetteAssets {
  return mergeParts([
    // Three crossing medical rings make a large spherical orbital silhouette.
    transform(new THREE.TorusGeometry(2.25, 0.09, 6, 32)),
    transform(new THREE.TorusGeometry(2.25, 0.09, 6, 32), [0, 0, 0], [HPI, 0, 0]),
    transform(new THREE.TorusGeometry(2.25, 0.09, 6, 32), [0, 0, 0], [0, HPI, 0]),
    transform(new THREE.CylinderGeometry(0.11, 0.11, 4.8, 6), [0, 0, 0]),
    transform(new THREE.ConeGeometry(0.34, 1.05, 8), [0, 2.85, 0]),
    transform(new THREE.ConeGeometry(0.34, 1.05, 8), [0, -2.85, 0], [0, 0, Math.PI]),
    transform(new THREE.OctahedronGeometry(0.38, 0), [0, 0, 2.35], [0, 0, 0], [1, 1, 1.5]),
    transform(new THREE.OctahedronGeometry(0.38, 0), [0, 0, -2.35], [0, 0, 0], [1, 1, 1.5]),
  ], 'orbital-halo');
}

function buildSalvageKit(): SilhouetteAssets {
  return mergeParts([
    // An oversized left magnetic claw and right cargo cage exaggerate asymmetry.
    transform(new THREE.BoxGeometry(0.22, 0.28, 3.7), [-3.15, 0.72, -1.0], [0, -0.05, 0]),
    transform(new THREE.BoxGeometry(0.22, 0.28, 3.7), [-3.15, -0.72, -1.0], [0, 0.05, 0]),
    transform(new THREE.BoxGeometry(0.24, 1.65, 0.34), [-3.15, 0, 0.75]),
    transform(new THREE.ConeGeometry(0.28, 1.1, 5), [-3.15, 0.72, -3.35], [-HPI, 0, 0]),
    transform(new THREE.ConeGeometry(0.28, 1.1, 5), [-3.15, -0.72, -3.35], [-HPI, 0, 0]),
    transform(new THREE.BoxGeometry(2.35, 1.45, 2.35), [2.65, 0, 0.7], [0.04, -0.12, 0.08]),
    transform(new THREE.BoxGeometry(0.16, 2.2, 2.9), [4.0, 0, 0.65], [0, 0.08, 0]),
    transform(new THREE.DodecahedronGeometry(0.68, 0), [2.65, 0.22, 2.2], [0, 0, 0], [1.25, 0.85, 1.1]),
    transform(new THREE.BoxGeometry(0.2, 2.6, 0.28), [1.25, 1.45, 0.9], [0, 0, -0.45]),
    transform(new THREE.TorusGeometry(1.45, 0.1, 6, 24), [2.1, 0, 2.4], [HPI, 0, 0]),
  ], 'asymmetric-claw');
}

function buildKit(mode: CompanionMode): SilhouetteAssets {
  if (mode === 'repair') return buildRepairKit();
  if (mode === 'salvage') return buildSalvageKit();
  return buildAssaultKit();
}

export function attachCompanionSilhouette(model: ShipModel, mode: CompanionMode): void {
  if (model.userData.silhouetteKit) return;
  const spec = COMPANION_MODE_SPECS[mode];
  const assets = buildKit(mode);
  const fillMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color(spec.color).multiplyScalar(0.055),
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const lineMaterial = new THREE.LineBasicMaterial({
    color: neon(spec.accent, 2.35),
    toneMapped: false,
  });
  const kit = new THREE.Group();
  kit.name = `companion-${assets.profile}`;
  kit.add(
    new THREE.Mesh(assets.fill, fillMaterial),
    new THREE.LineSegments(assets.edge, lineMaterial),
  );
  if (mode === 'salvage') kit.rotation.z = -0.08;
  model.add(kit);
  model.userData.silhouetteKit = kit;
  model.userData.silhouetteProfile = assets.profile;

  const dispose = model.userData.dispose as (() => void) | undefined;
  model.userData.dispose = () => {
    assets.fill.dispose();
    assets.edge.dispose();
    fillMaterial.dispose();
    lineMaterial.dispose();
    dispose?.();
  };
}

export function updateCompanionSilhouette(model: ShipModel, mode: CompanionMode, time: number): void {
  const kit = model.userData.silhouetteKit as THREE.Group | undefined;
  if (!kit) return;
  if (mode === 'repair') {
    kit.rotation.y = time * 0.42;
    kit.rotation.x = Math.sin(time * 0.7) * 0.12;
  } else if (mode === 'salvage') {
    kit.rotation.z = -0.08 + Math.sin(time * 1.2) * 0.035;
    kit.rotation.y = Math.sin(time * 0.65) * 0.08;
  } else {
    kit.rotation.z = Math.sin(time * 3.2) * 0.018;
  }
}
