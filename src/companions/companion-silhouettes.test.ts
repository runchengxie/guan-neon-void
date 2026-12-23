import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { ShipModel } from '../types/entities.js';
import type { CompanionMode } from '../types/settings.js';
import { attachCompanionSilhouette, updateCompanionSilhouette } from './companion-silhouettes.js';

function makeModel(): ShipModel {
  const model = new THREE.Group() as ShipModel;
  model.userData.dispose = vi.fn();
  return model;
}

function bounds(model: ShipModel): { size: THREE.Vector3; center: THREE.Vector3 } {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  return {
    size: box.getSize(new THREE.Vector3()),
    center: box.getCenter(new THREE.Vector3()),
  };
}

describe('companion silhouette kits', () => {
  it('assigns three strongly differentiated profiles', () => {
    const expected: Record<CompanionMode, string> = {
      assault: 'wide-spear',
      repair: 'orbital-halo',
      salvage: 'asymmetric-claw',
    };
    for (const mode of Object.keys(expected) as CompanionMode[]) {
      const model = makeModel();
      attachCompanionSilhouette(model, mode);
      expect(model.userData.silhouetteProfile).toBe(expected[mode]);
      expect(model.userData.silhouetteKit).toBeInstanceOf(THREE.Group);
    }
  });

  it('keeps assault wide, repair spherical and salvage visibly asymmetric', () => {
    const assault = makeModel();
    const repair = makeModel();
    const salvage = makeModel();
    attachCompanionSilhouette(assault, 'assault');
    attachCompanionSilhouette(repair, 'repair');
    attachCompanionSilhouette(salvage, 'salvage');

    const assaultBounds = bounds(assault);
    const repairBounds = bounds(repair);
    const salvageBounds = bounds(salvage);

    expect(assaultBounds.size.x).toBeGreaterThan(6);
    expect(assaultBounds.size.x).toBeGreaterThan(assaultBounds.size.y * 2);
    expect(repairBounds.size.x).toBeGreaterThan(4);
    expect(repairBounds.size.y).toBeGreaterThan(5);
    expect(Math.abs(repairBounds.center.x)).toBeLessThan(0.1);
    expect(salvageBounds.size.x).toBeGreaterThan(7);
    expect(Math.abs(salvageBounds.center.x)).toBeGreaterThan(0.25);
  });

  it('animates support silhouettes without moving the model root', () => {
    const repair = makeModel();
    attachCompanionSilhouette(repair, 'repair');
    const kit = repair.userData.silhouetteKit as THREE.Group;
    updateCompanionSilhouette(repair, 'repair', 2);
    expect(kit.rotation.y).toBeCloseTo(0.84);
    expect(repair.rotation.x).toBe(0);
    expect(repair.rotation.y).toBe(0);
    expect(repair.rotation.z).toBe(0);
  });
});
