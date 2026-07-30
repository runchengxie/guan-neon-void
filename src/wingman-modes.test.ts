import { describe, expect, it } from 'vitest';
import { nextWingmanMode, WINGMAN_MODE_ORDER, WINGMAN_MODE_SPECS } from './wingman-modes.js';

describe('AI incarnation order', () => {
  it('cycles assault → repair → salvage → assault', () => {
    expect(WINGMAN_MODE_ORDER).toEqual(['assault', 'repair', 'salvage']);
    expect(nextWingmanMode('assault')).toBe('repair');
    expect(nextWingmanMode('repair')).toBe('salvage');
    expect(nextWingmanMode('salvage')).toBe('assault');
  });

  it('keeps every incarnation in a forward escort formation', () => {
    for (const mode of WINGMAN_MODE_ORDER) {
      const [x, y, z] = WINGMAN_MODE_SPECS[mode].formation;
      expect(Math.abs(x)).toBeLessThanOrEqual(16);
      expect(y).toBeGreaterThan(0);
      expect(z).toBeLessThanOrEqual(-12);
    }
    expect(WINGMAN_MODE_SPECS.salvage.formation).toEqual([14, 3, -14]);
  });
});
