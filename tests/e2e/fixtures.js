import { test as base } from '@playwright/test';
import { isolateTestPointer } from '../../scripts/pointer-isolation.mjs';

export { devices, expect } from '@playwright/test';

export const test = base.extend({
  context: async ({ context }, use) => {
    await isolateTestPointer(context);
    await use(context);
  },
});
