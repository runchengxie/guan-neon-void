import { test as base } from '@playwright/test';
import { isolateTestPointer } from '../../scripts/pointer-isolation.mjs';

export { devices, expect } from '@playwright/test';

export const test = base.extend({
  pilotLocale: ['zh-CN', { option: true }],
  context: async ({ context, pilotLocale }, use) => {
    await isolateTestPointer(context);
    if (pilotLocale) {
      await context.addInitScript(value => {
        if (!localStorage.getItem('neonvoid.locale')) localStorage.setItem('neonvoid.locale', value);
      }, pilotLocale);
    }
    await use(context);
  },
});
