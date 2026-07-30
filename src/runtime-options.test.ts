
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
      companionIdentity: 'presets',
    });
  });

  it('sanitizes invalid wave values', () => {
    expect(parseRuntimeOptions('?wave=nope&metrics')).toEqual({
      autotest: false,
      autoWave: 0,
      metrics: true,
      e2e: false,
      story: false,
      companionIdentity: 'presets',
    });
  });

  it('detects the e2e flag', () => {
    expect(parseRuntimeOptions('?e2e').e2e).toBe(true);
    expect(parseRuntimeOptions('').e2e).toBe(false);
    expect(parseRuntimeOptions('?story').story).toBe(true);
    expect(parseRuntimeOptions('').story).toBe(false);
  });

  it('uses same-AI presets by default and keeps the old incarnation presentation available', () => {
    expect(parseRuntimeOptions('').companionIdentity).toBe('presets');
    expect(parseRuntimeOptions('?companionIdentity=presets').companionIdentity).toBe('presets');
    expect(parseRuntimeOptions('?companionIdentity=unknown').companionIdentity).toBe('presets');
    expect(parseRuntimeOptions('?version=old').companionIdentity).toBe('incarnations');
    expect(parseRuntimeOptions('?version=old&companionIdentity=presets').companionIdentity).toBe('incarnations');
  });
});
