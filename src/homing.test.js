
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { turnDirectionToward } from './homing.js';

describe('turnDirectionToward', () => {
  it('keeps the current object and normalizes the result', () => {
    const current = new THREE.Vector3(1, 0, 0);
    const target = new THREE.Vector3(0, 1, 0);
    const result = turnDirectionToward(current, target, Math.PI / 4);
    expect(result).toBe(current);
    expect(result.length()).toBeCloseTo(1);
    expect(result.x).toBeGreaterThan(0);
    expect(result.y).toBeGreaterThan(0);
  });

  it('reaches the target when the turn allowance is sufficient', () => {
    const current = new THREE.Vector3(1, 0, 0);
    const target = new THREE.Vector3(0, 1, 0);
    turnDirectionToward(current, target, Math.PI);
    expect(current.x).toBeCloseTo(0);
    expect(current.y).toBeCloseTo(1);
  });

  it('does not turn when the allowance is negative', () => {
    const current = new THREE.Vector3(1, 0, 0);
    turnDirectionToward(current, new THREE.Vector3(0, 1, 0), -1);
    expect(current.x).toBeCloseTo(1);
    expect(current.y).toBeCloseTo(0);
  });
});
