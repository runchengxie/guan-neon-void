
import { describe, expect, it } from 'vitest';
import { parseRuntimeOptions } from './runtime-options.js';

describe('parseRuntimeOptions', () => {
  it('enables metrics for autotest mode', () => {
    expect(parseRuntimeOptions('?autotest&wave=10')).toEqual({
      autotest: true,
      autoWave: 10,
      metrics: true,
      e2e: false,
      story: false,
    });
  });

  it('sanitizes invalid wave values', () => {
    expect(parseRuntimeOptions('?wave=nope&metrics')).toEqual({
      autotest: false,
      autoWave: 0,
      metrics: true,
      e2e: false,
      story: false,
    });
  });

  it('detects the e2e and story flags', () => {
    expect(parseRuntimeOptions('?e2e').e2e).toBe(true);
    expect(parseRuntimeOptions('').e2e).toBe(false);
    expect(parseRuntimeOptions('?story').story).toBe(true);
    expect(parseRuntimeOptions('').story).toBe(false);
  });

  it('ignores the removed version=old switch', () => {
    expect(parseRuntimeOptions('?version=old').story).toBe(false);
    expect(parseRuntimeOptions('?version=old').autotest).toBe(false);
  });
});
