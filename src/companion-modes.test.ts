import { describe, expect, it } from 'vitest';
import { COMPANION_MODE_ORDER, COMPANION_MODE_SPECS, nextCompanionMode } from './companion-modes.js';

describe('AI incarnation order', () => {
  it('cycles assault → repair → salvage → assault', () => {
    expect(COMPANION_MODE_ORDER).toEqual(['assault', 'repair', 'salvage']);
    expect(nextCompanionMode('assault')).toBe('repair');
    expect(nextCompanionMode('repair')).toBe('salvage');
    expect(nextCompanionMode('salvage')).toBe('assault');
  });

  it('keeps every incarnation in a forward escort formation', () => {
    for (const mode of COMPANION_MODE_ORDER) {
      const [x, y, z] = COMPANION_MODE_SPECS[mode].formation;
      expect(Math.abs(x)).toBeLessThanOrEqual(16);
      expect(y).toBeGreaterThan(0);
      expect(z).toBeLessThanOrEqual(-12);
    }
    expect(COMPANION_MODE_SPECS.salvage.formation).toEqual([14, 3, -14]);
  });
});
