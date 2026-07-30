import { describe, expect, it } from 'vitest';
import {
  preserveSalvageLife,
  SALVAGE_COLLECT_RADIUS,
  SALVAGE_LIFE_FLOOR,
  salvageRecallSpeed,
} from './salvage-rules.js';

describe('salvage recall rules', () => {
  it('keeps recalled powerups alive long enough to reach the player', () => {
    expect(preserveSalvageLife(0.1)).toBe(SALVAGE_LIFE_FLOOR);
    expect(preserveSalvageLife(12)).toBe(12);
  });

  it('pulls nearby and distant drops at bounded speeds', () => {
    expect(salvageRecallSpeed(SALVAGE_COLLECT_RADIUS + 1)).toBe(130);
    expect(salvageRecallSpeed(1000)).toBe(360);
  });

  it('lets the Luko field upgrade scale recall speed', () => {
    expect(salvageRecallSpeed(100, 1.18)).toBeCloseTo(130 * 1.18);
  });
});
