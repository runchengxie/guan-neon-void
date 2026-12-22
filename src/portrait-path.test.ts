import { expect, it } from 'vitest';
import { portraitPath } from './portrait-path.js';

it('loads portraits from the game directory on both Pages hosts', () => {
  for (const base of ['https://example.org/', 'https://example.org/game/']) {
    expect(new URL(portraitPath('/avatars/nova-smile.webp'), base).href).toBe(`${base}avatars/nova-smile.webp`);
  }
  expect(portraitPath('https://example.org/a.webp')).toBe('https://example.org/a.webp');
});
