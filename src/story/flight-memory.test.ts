import { expect, it } from 'vitest';
import { FlightMemory } from './flight-memory.js';

it('remembers the failed wave across launches and defers to mission radio', () => {
  const memory = new FlightMemory();
  const data = new Map<string, string>();
  memory.finish({ setItem: (key, value) => data.set(key, value) }, 7);
  memory.begin({ getItem: key => data.get(key) ?? null });
  memory.enter(6);
  expect(memory.take(9, false)).toBeNull();
  memory.enter(7);
  expect(memory.take(4, false)).toBeNull();
  expect(memory.take(2, true)).toBeNull();
  expect(memory.take(1, false)).toBe('retry');
  memory.enter(7);
  expect(memory.take(5, false)).toBeNull();
});

it('prioritizes low hull, limits repeat lines and tolerates blocked storage', () => {
  const memory = new FlightMemory();
  const fail = () => { throw Error('blocked'); };
  memory.finish({ setItem: fail }, 1);
  memory.begin({ getItem: fail });
  memory.enter(1);
  memory.kill(3, 0.21);
  expect(memory.take(5, false)).toBeNull();
  memory.kill(4, 0.9);
  expect(memory.take(1, false)).toBe('streak');
  memory.kill(5, 0.2);
  expect(memory.take(11, false)).toBeNull();
  expect(memory.take(1, false)).toBe('clutch');
  memory.kill(6, 0.1);
  expect(memory.take(20, false)).toBeNull();
});
