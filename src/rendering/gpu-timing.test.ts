import { expect, it, vi } from 'vitest';
import { GpuTiming } from './gpu-timing.js';

function context(available = true) {
  const gl = {
    canvas: new EventTarget(),
    getExtension: () => available ? { TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 } : null,
    getQuery: () => null,
    getParameter: vi.fn(() => false),
    QUERY_RESULT_AVAILABLE: 3,
    QUERY_RESULT: 4,
    getQueryParameter: vi.fn((_, key): boolean | number => key === 3 || 18e6),
    isContextLost: () => false,
    createQuery: () => ({}),
    deleteQuery: vi.fn(),
    beginQuery: vi.fn(),
    endQuery: vi.fn(),
  };
  return { gl, timer: new GpuTiming(gl as unknown as WebGL2RenderingContext) };
}

it('skips unavailable GPU timers', () => {
  const { gl, timer } = context(false);
  timer.begin(0);
  timer.end();
  expect(timer.mean(0)).toBeNull();
  expect(gl.beginQuery).not.toHaveBeenCalled();
});

it('does not block on pending samples or report invalid timing data', () => {
  const { gl, timer } = context();
  timer.begin(0);
  timer.end();
  gl.getQueryParameter.mockReturnValueOnce(false);
  timer.begin(250);
  timer.end();
  expect(gl.beginQuery).toHaveBeenCalledTimes(1);
  for (const now of [500, 750, 1000]) {
    timer.begin(now);
    timer.end();
  }
  expect(timer.mean(1000)).toBe(18);
  expect(timer.mean(5000)).toBeNull();
  gl.getParameter.mockReturnValueOnce(true);
  timer.begin(1250);
  timer.end();
  expect(timer.mean(1250)).toBeNull();
  expect(gl.beginQuery.mock.calls.length).toBe(gl.endQuery.mock.calls.length);
});
