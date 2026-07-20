import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { open: false, allowedHosts: ['.ngrok.app'] },
  preview: { allowedHosts: ['.ngrok.app'] },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // three.js in its own chunk: game-code changes don't invalidate the
        // large, rarely-changing library in the browser cache
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three';
        },
      },
    },
  },
});
