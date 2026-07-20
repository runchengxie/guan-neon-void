// Renders the NEON VOID app icon (inline SVG below) into the PNG sizes the
// PWA manifest needs. Rerun after changing the artwork:
//   node scripts/generate-icons.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const OUT_DIR = path.resolve('public/icons');

// Neon look matching the game: deep space background, cyan wireframe fighter
// with a magenta engine flare. Ship stays inside the central 60% so the same
// artwork works as a maskable icon.
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="40%" r="78%">
      <stop offset="0%" stop-color="#0a1234"/>
      <stop offset="55%" stop-color="#040822"/>
      <stop offset="100%" stop-color="#020309"/>
    </radialGradient>
    <linearGradient id="flare" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ff2fd6"/>
      <stop offset="100%" stop-color="#ff2fd6" stop-opacity="0"/>
    </linearGradient>
    <filter id="glow" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="9" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>

  <rect width="512" height="512" fill="url(#bg)"/>

  <g fill="#9adfff">
    <circle cx="82" cy="96" r="3"/>
    <circle cx="430" cy="70" r="2.4"/>
    <circle cx="368" cy="150" r="2"/>
    <circle cx="120" cy="392" r="2.4"/>
    <circle cx="452" cy="330" r="3"/>
    <circle cx="60" cy="248" r="2"/>
    <circle cx="300" cy="60" r="2"/>
    <circle cx="210" cy="448" r="2"/>
    <circle cx="390" cy="430" r="2.2"/>
  </g>

  <g filter="url(#glow)">
    <path d="M256 300 L226 384 L256 356 L286 384 Z" fill="url(#flare)" opacity="0.9"/>
    <path d="M256 118 L342 350 L256 306 L170 350 Z"
      fill="#04202c" stroke="#00f6ff" stroke-width="12"
      stroke-linejoin="round"/>
    <path d="M256 170 L256 292" stroke="#00f6ff" stroke-width="8" stroke-linecap="round" opacity="0.85"/>
    <circle cx="256" cy="206" r="14" fill="#00f6ff"/>
  </g>
</svg>
`;

const OUTPUTS = [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['maskable-512.png', 512],
  ['apple-touch-icon.png', 180],
];

await mkdir(OUT_DIR, { recursive: true });
await writeFile(path.join(OUT_DIR, 'icon.svg'), ICON_SVG);

const source = Buffer.from(ICON_SVG);
for (const [file, size] of OUTPUTS) {
  await sharp(source, { density: 300 })
    .resize(size, size)
    .png()
    .toFile(path.join(OUT_DIR, file));
  console.log(`generated public/icons/${file} (${size}x${size})`);
}
