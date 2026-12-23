/// <reference types="vite/client" />

// Ambient module + global declarations for things tsc can't infer from the
// runtime environment. This file only exists to make `npm run typecheck`
// (checkJs) pass; it has no effect on the Vite/esbuild build.
// Official virtual-module types shipped with the PWA plugin.
/// <reference types="vite-plugin-pwa/vanillajs" />

declare global {
  interface Window {
    /** Test hook exposed behind ?e2e (see src/main.ts). */
    __NEON_VOID_TEST__?: any;
    /** Older-WebKit prefixed AudioContext constructor. */
    webkitAudioContext?: typeof AudioContext;
  }
}

export {};

// Minimal ambient shims for Node built-ins used by a couple of headless tests
// (story-data.test.ts reads portrait SVGs from disk). These avoid pulling in
// @types/node; they only declare the few functions the tests touch.
declare module 'node:fs' {
  export function existsSync(path: any): boolean;
}

declare module 'node:url' {
  export function fileURLToPath(url: any): string;
}
