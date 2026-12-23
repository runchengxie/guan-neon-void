import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clamp, damp, neon, rand, randInt } from './utils.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('clamp', () => {
  it('returns the value when inside the range', () => {
    expect(clamp(5, 0, 10)).toBe(5);
  });

  it('clamps to the lower and upper bounds', () => {
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(42, 0, 10)).toBe(10);
  });
});

describe('rand / randInt', () => {
  it('maps the lower random boundary to the lower value', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(rand(2, 5)).toBe(2);
    expect(randInt(1, 3)).toBe(1);
  });

  it('keeps the upper random boundary inside the requested range', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999999999);
    expect(rand(2, 5)).toBeLessThan(5);
    expect(randInt(1, 3)).toBe(3);
  });
});

describe('damp', () => {
  it('moves toward the target without overshooting', () => {
    const next = damp(0, 10, 4, 1 / 60);
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThan(10);
  });

  it('keeps the current value when dt is zero', () => {
    expect(damp(3, 10, 4, 0)).toBe(3);
  });

  it('is frame-rate independent', () => {
    const oneStep = damp(0, 10, 4, 0.2);
    const half = damp(0, 10, 4, 0.1);
    const twoSteps = damp(half, 10, 4, 0.1);
    expect(twoSteps).toBeCloseTo(oneStep, 10);
  });

  it('converges to the target for a large dt', () => {
    expect(damp(0, 10, 4, 100)).toBeCloseTo(10, 5);
  });
});

describe('neon', () => {
  it('scales the color by the given intensity', () => {
    const color = neon(0xff0000, 2);
    expect(color.r).toBeCloseTo(2, 5);
    expect(color.g).toBe(0);
    expect(color.b).toBe(0);
  });

  it('defaults to intensity 2', () => {
    const color = neon(0x808080);
    const base = new THREE.Color(0x808080);
    expect(color.r).toBeCloseTo(base.r * 2, 5);
  });
});
