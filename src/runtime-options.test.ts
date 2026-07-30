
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
      companionIdentity: 'incarnations',
    });
  });

  it('sanitizes invalid wave values', () => {
    expect(parseRuntimeOptions('?wave=nope&metrics')).toEqual({
      autotest: false,
      autoWave: 0,
      metrics: true,
      e2e: false,
      story: false,
      companionIdentity: 'incarnations',
    });
  });

  it('detects the e2e flag', () => {
    expect(parseRuntimeOptions('?e2e').e2e).toBe(true);
    expect(parseRuntimeOptions('').e2e).toBe(false);
    expect(parseRuntimeOptions('?story').story).toBe(true);
    expect(parseRuntimeOptions('').story).toBe(false);
  });

  it('enables the parallel same-AI preset presentation explicitly', () => {
    expect(parseRuntimeOptions('?companionIdentity=presets').companionIdentity).toBe('presets');
    expect(parseRuntimeOptions('?companionIdentity=unknown').companionIdentity).toBe('incarnations');
  });
});
