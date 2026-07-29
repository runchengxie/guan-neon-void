import { describe, expect, it } from 'vitest';
import { nextWingmanMode, WINGMAN_MODE_ORDER } from './wingman-modes.js';

describe('AI incarnation order', () => {
  it('cycles assault → repair → salvage → assault', () => {
    expect(WINGMAN_MODE_ORDER).toEqual(['assault', 'repair', 'salvage']);
    expect(nextWingmanMode('assault')).toBe('repair');
    expect(nextWingmanMode('repair')).toBe('salvage');
    expect(nextWingmanMode('salvage')).toBe('assault');
  });
});
