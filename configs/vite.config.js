import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { visualizer } from 'rollup-plugin-visualizer';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  base: './',
  server: { open: false, allowedHosts: ['.ngrok.app'] },
  preview: { allowedHosts: ['.ngrok.app'] },
  plugins: [
    {
      name: 'compact-shaders',
      apply: 'build',
      transform(code, id) {
        if (id.endsWith('.ts') && id.includes('/src/')) {
          // Only touch complete, static GLSL templates. Keep directives on their own lines.
          return code.replace(/\x60[^\x60$]*void main\s*\([^\x60$]*\x60/g, (shader) =>
            shader
              .replace(/\/\/[^\n]*/g, '')
              .replace(/[ \t]+/g, ' ')
              .replace(/ *([,;{}()*=]) */g, '$1')
              .replace(/\n +/g, '\n'),
          );
        }
        if (!id.endsWith('/three/build/three.module.js')) return;
        // Keep GLSL line boundaries and preprocessor directives intact.
        return code.replace(/^(?:var|const) [\w$]+ = ".*\\n.*";$/gm, (line) =>
          line
            .split('\\n')
            .map((part) =>
              part.includes('#')
                ? part
                : part
                    .replaceAll('\\t', ' ')
                    .trim()
                    .replace(/ *([,;{}()*=]) */g, '$1'),
            )
            .join('\\n'),
        );
      },
    },
    mode === 'github-pages' && {
      name: 'static-game',
      transformIndexHtml(html) {
        return html.replace(/<script [^>]*static\.cloudflareinsights\.com[^>]*><\/script>/, '');
      },
      writeBundle({ dir }) {
        for (const folder of ['icons', 'avatars', 'chapters']) {
          cpSync(join('public', folder), join(dir, folder), { recursive: true });
        }
      },
    },
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'NEON VOID · 3D Space Combat',
        short_name: 'NEON VOID',
        description:
          'Fly a fighter through six sectors in Story or chase a daily combo goal in Solo.',
        lang: 'en-US',
        display: 'fullscreen',
        orientation: 'landscape',
        start_url: './',
        scope: './',
        background_color: '#020308',
        theme_color: '#020309',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: [
          '**/*.{js,css,html,svg,png,webmanifest}',
          'assets/*.json',
          'assets/*.webp',
          'avatars/*.webp',
          'chapters/*.webp',
        ],
        // Historical portraits stay at their existing URLs for older tabs.
        globIgnores: [
          'feedback-admin.html',
          'story/**',
          'avatars/boss-nova-*.webp',
          'avatars/companion-{neutral,smile,serious,battle}-v4.webp',
          'avatars/companion-repair-*-v1.webp',
          'avatars/companion-repair-v1.webp',
          'avatars/companion-salvage-*-v2.webp',
          'avatars/companion-salvage-v2.webp',
        ],
        // the three.js chunk exceeds the 2 MiB workbox default
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
    // Bundle visualizer — only active for `npm run analyze` (ANALYZE=1),
    // so it never slows or pollutes a normal build.
    ...(process.env.ANALYZE
      ? [
          visualizer({
            filename: 'dist/stats.html',
            gzipSize: true,
            brotliSize: true,
            template: 'treemap',
          }),
        ]
      : []),
  ],
  build: {
    copyPublicDir: mode !== 'github-pages',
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
}));
