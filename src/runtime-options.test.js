
import { describe, expect, it } from 'vitest';
import { parseRuntimeOptions } from './runtime-options.js';

describe('parseRuntimeOptions', () => {
  it('enables metrics for autotest mode', () => {
    expect(parseRuntimeOptions('?autotest&wave=10')).toEqual({
      autotest: true,
      autoWave: 10,
      metrics: true,
    });
  });

  it('sanitizes invalid wave values', () => {
    expect(parseRuntimeOptions('?wave=nope&metrics')).toEqual({
      autotest: false,
      autoWave: 0,
      metrics: true,
    });
  });
});
