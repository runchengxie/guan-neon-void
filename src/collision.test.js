
import { describe, expect, it } from 'vitest';
import { raySphereHit, segmentSphereHit } from './collision.js';

describe('segmentSphereHit', () => {
  it('returns the normalized hit position along the segment', () => {
    expect(segmentSphereHit(0, 0, 0, 10, 0, 0, 5, 0, 0, 1)).toBeCloseTo(0.5);
  });

  it('clamps the closest point to both endpoints', () => {
    expect(segmentSphereHit(0, 0, 0, 10, 0, 0, -0.5, 0, 0, 1)).toBe(0);
    expect(segmentSphereHit(0, 0, 0, 10, 0, 0, 10.5, 0, 0, 1)).toBe(1);
  });

  it('returns -1 for a miss and handles a zero-length segment', () => {
    expect(segmentSphereHit(0, 0, 0, 10, 0, 0, 5, 2, 0, 1)).toBe(-1);
    expect(segmentSphereHit(0, 0, 0, 0, 0, 0, 0.5, 0, 0, 1)).toBe(0);
  });
});

describe('raySphereHit', () => {
  it('detects a sphere inside the ray range', () => {
    expect(raySphereHit(0, 0, 0, 1, 0, 0, 5, 0, 0, 1, 10)).toBe(5);
  });

  it('rejects misses and targets beyond the range', () => {
    expect(raySphereHit(0, 0, 0, 1, 0, 0, 5, 2, 0, 1, 10)).toBe(-1);
    expect(raySphereHit(0, 0, 0, 1, 0, 0, 12, 0, 0, 1, 10)).toBe(-1);
  });
});
