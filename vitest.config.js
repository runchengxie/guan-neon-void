import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./tests/language.ts'],
    include: ['src/**/*.test.ts', 'scripts/*.test.mjs'],
  },
});
