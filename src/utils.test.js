import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { clamp, damp, damp3, lerp, neon, rand, randInt } from './utils.js';

describe('clamp', () => {
  it('returns the value when inside the range', () => {
    expect(clamp(5, 0, 10)).toBe(5);
  });

  it('clamps to the lower and upper bounds', () => {
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(42, 0, 10)).toBe(10);
  });
});

describe('lerp', () => {
  it('interpolates between the endpoints', () => {
    expect(lerp(0, 10, 0)).toBe(0);
    expect(lerp(0, 10, 1)).toBe(10);
    expect(lerp(0, 10, 0.5)).toBe(5);
    expect(lerp(-10, 10, 0.75)).toBe(5);
  });
});

describe('rand / randInt', () => {
  it('rand stays within [a, b)', () => {
    for (let i = 0; i < 200; i++) {
      const v = rand(2, 5);
      expect(v).toBeGreaterThanOrEqual(2);
      expect(v).toBeLessThan(5);
    }
  });

  it('randInt returns integers within [a, b]', () => {
    const seen = new Set();
    for (let i = 0; i < 500; i++) {
      const v = randInt(1, 3);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(3);
      seen.add(v);
    }
    expect(seen).toEqual(new Set([1, 2, 3]));
  });
});

describe('damp', () => {
  it('moves toward the target without overshooting', () => {
    const next = damp(0, 10, 4, 1 / 60);
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThan(10);
  });

  it('is frame-rate independent: one big step equals two half steps', () => {
    const oneStep = damp(0, 10, 4, 0.2);
    const half = damp(0, 10, 4, 0.1);
    const twoSteps = damp(half, 10, 4, 0.1);
    expect(twoSteps).toBeCloseTo(oneStep, 10);
  });

  it('converges to the target for large dt', () => {
    expect(damp(0, 10, 4, 100)).toBeCloseTo(10, 5);
  });
});

describe('damp3', () => {
  it('moves each component toward the target and returns the same object', () => {
    const v = new THREE.Vector3(0, 0, 0);
    const out = damp3(v, 1, 2, 3, 4, 100);
    expect(out).toBe(v);
    expect(v.x).toBeCloseTo(1, 5);
    expect(v.y).toBeCloseTo(2, 5);
    expect(v.z).toBeCloseTo(3, 5);
  });
});

describe('neon', () => {
  it('scales the color by the given intensity', () => {
    const c = neon(0xff0000, 2);
    expect(c.r).toBeCloseTo(2, 5);
    expect(c.g).toBe(0);
    expect(c.b).toBe(0);
  });

  it('defaults to intensity 2', () => {
    const c = neon(0x808080);
    const base = new THREE.Color(0x808080);
    expect(c.r).toBeCloseTo(base.r * 2, 5);
  });
});
