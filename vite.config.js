import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { open: false, allowedHosts: ['.ngrok.app'] },
  preview: { allowedHosts: ['.ngrok.app'] },
  build: { target: 'es2020', chunkSizeWarningLimit: 1200 },
});
