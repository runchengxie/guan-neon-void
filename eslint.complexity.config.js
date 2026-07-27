import baseConfig from './eslint.config.js';

// NOTE: the game source has fully migrated from .js to .ts. ESLint's default
// espree parser can't parse TypeScript, and no typescript-eslint release
// supports the TypeScript 7.x toolchain used here, so the complexity report
// currently covers the remaining .js tooling/config files (same scope the
// main `eslint .` lint already covers). When a TS7-compatible parser lands,
// switch `files` to ['src/**/*.ts'] and add the parser.
export default [
  ...baseConfig,
  {
    name: 'project/complexity-report',
    files: ['**/*.js', '**/*.mjs', '**/*.cjs'],
    ignores: ['**/*.test.js', 'dist/**', 'node_modules/**'],
    rules: {
      complexity: ['warn', 20],
      'max-depth': ['warn', 4],
      'max-lines-per-function': ['warn', {
        max: 120,
        skipBlankLines: true,
        skipComments: true,
      }],
    },
  },
];
