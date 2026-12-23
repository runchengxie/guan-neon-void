// Local bundle-size budget check. Run `npm run check:size` after
// `npm run build`. It gzips every built asset in dist/assets and fails (exit 1)
// if anything exceeds the budgets below.
//
// These numbers are a *starting baseline* derived from the current build
// (three.js ~140KB gz, game ~43KB gz, css ~6KB gz). Tighten them as the code
// shrinks. This is intentionally NOT wired into the pre-push gate or CI — it's
// an on-demand guard you run when you suspect a bundle regression.

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const BUDGET = {
  js: { perFileKb: 180, totalKb: 240 }, // three ~140, game ~43; headroom for growth
  css: { perFileKb: 30 },
};

const assetsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'assets');

let failures = 0;
let shadersKb = 0;
let fleetKb = 0;
const totals = { js: 0, css: 0 };

for (const name of readdirSync(assetsDir)) {
  const ext = name.split('.').pop();
  if (/^shaders-.*\.json$/.test(name)) {
    shadersKb += gzipSync(readFileSync(join(assetsDir, name))).length / 1024;
  }
  if (ext !== 'js' && ext !== 'css') continue;
  const buf = readFileSync(join(assetsDir, name));
  const kb = gzipSync(buf).length / 1024;
  totals[ext] += kb;
  if (/^bridge-.*\.js$/.test(name)) fleetKb += kb;

  const limit = BUDGET[ext].perFileKb;
  const ok = kb <= limit;
  if (!ok) failures += 1;
  console.log(`${ok ? '✓' : '✗'} ${name}: ${kb.toFixed(1)} KB gz (budget ${limit} KB)`);
}

console.log(`\nJS total:  ${totals.js.toFixed(1)} KB gz (budget ${BUDGET.js.totalKb} KB)`);
console.log(`Shader data: ${shadersKb.toFixed(1)} KB gz. JS + shaders: ${(totals.js + shadersKb).toFixed(1)} KB gz`);
// Include externalized shaders in the startup budget. Count Workbox conservatively.
const startupKb = totals.js + shadersKb - fleetKb;
console.log(`Startup JS + shaders: ${startupKb.toFixed(1)} KB gz. Deferred fleet: ${fleetKb.toFixed(1)} KB gz`);
if (startupKb > BUDGET.js.totalKb) {
  failures += 1;
  console.error('Startup scripts and shaders exceed budget');
}
if (totals.js > BUDGET.js.totalKb) {
  failures += 1;
  console.log(`✗ JS total exceeds budget`);
}

if (failures > 0) {
  console.error(`\n${failures} size budget violation(s) — see scripts/check-size.mjs to adjust.`);
  process.exit(1);
}
console.log('\nAll bundle sizes within budget.');
