
import baseConfig from './eslint.config.js';

export default [
  ...baseConfig,
  {
    name: 'project/complexity-report',
    files: ['src/**/*.js'],
    ignores: ['src/**/*.test.js'],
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
