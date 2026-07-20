import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { Input } from './input.js';
import { AudioSys } from './audio.js';
import { Effects } from './effects.js';
import { Environment } from './environment.js';
import { Projectiles } from './projectiles.js';
import { EnemyManager } from './enemies.js';
import { Player } from './player.js';
import { HUD } from './hud.js';
import { clamp } from './utils.js';
import { AutotestController } from './autotest.js';
import { GameSession } from './game-session.js';
import { setupHangar } from './hangar.js';
import { RuntimeMetrics } from './metrics.js';
import { parseRuntimeOptions } from './runtime-options.js';
import { createUpgradePresenter } from './upgrade-screen.js';

const runtime = parseRuntimeOptions(location.search);

/* ---------------- renderer ---------------- */
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.domElement.className = 'game';
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020309);
scene.fog = new THREE.FogExp2(0x050614, 0.00055);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 9000);

/* bloom pipeline (MSAA render target keeps neon lines crisp) */
const rt = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
  type: THREE.HalfFloatType,
  samples: 4,
});
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight), 1.25, 0.6, 0.5);
composer.addPass(bloom);
composer.addPass(new OutputPass());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

/* ---------------- game context ---------------- */
const ctx = {
  renderer, scene, camera, composer,
  time: 0, dt: 0,
};
ctx.metrics = new RuntimeMetrics({ enabled: runtime.metrics });
const game = new GameSession(ctx, {
  storage: localStorage,
  autoTest: runtime.autotest,
  onMenuHighScore: updateMenuHi,
});
ctx.game = game;

/* ---------------- systems ---------------- */
ctx.input = new Input(renderer.domElement);
ctx.audio = new AudioSys();
ctx.fx = new Effects(ctx);
ctx.env = new Environment(ctx);
ctx.proj = new Projectiles(ctx);
ctx.enemies = new EnemyManager(ctx);
ctx.player = new Player(ctx);
ctx.hud = new HUD(ctx);
ctx.enemies.reset();

/* ---------------- ui wiring ---------------- */
const $ = (id) => document.getElementById(id);

function updateMenuHi() {
  $('menu-hi').textContent = game.hi > 0 ? `最高纪录 ${game.hi}` : '';
  $('ui-hi').textContent = String(game.hi);
}
updateMenuHi();

/* ---------------- hangar: ship & skin selection ---------------- */
setupHangar(ctx, { storage: localStorage, search: location.search });

$('btn-start').addEventListener('click', () => { ctx.audio.resume(); game.start(); });
$('btn-retry').addEventListener('click', () => { ctx.audio.resume(); game.start(); });
$('btn-menu').addEventListener('click', () => game.toMenu());
$('btn-quit').addEventListener('click', () => game.toMenu());
$('btn-resume').addEventListener('click', () => {
  game.pendingResume = true;
  ctx.input.lock();
});

ctx.input.onLockChange = (locked) => {
  if (!locked && game.state === 'playing' && !runtime.autotest) {
    game.state = 'paused';
    ctx.audio.laserStop();
    ctx.hud.showScreen('pause');
  } else if (locked && game.state === 'paused') {
    game.pendingResume = false;
    game.state = 'playing';
    ctx.hud.showScreen('none');
  }
};

/* ---------------- upgrade picks ---------------- */
const showUpgrades = createUpgradePresenter(ctx, game, { autoTest: runtime.autotest });

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') {
    ctx.audio.ensure();
    const muted = ctx.audio.toggleMute();
    if (game.state !== 'menu') ctx.hud.toast(muted ? '静音' : '声音开启', 0x88ccff);
  }
  if (e.code === 'Enter' && (game.state === 'menu' || game.state === 'gameover')) {
    ctx.audio.resume();
    game.start();
  }
});

/* ---------------- autotest hooks (headless smoke test) ---------------- */
const autotest = new AutotestController(ctx, game, {
  enabled: runtime.autotest,
  startWave: runtime.autoWave,
  globalObject: window,
});

/* ---------------- main loop ---------------- */
let lastT = performance.now();
let menuCamA = 0;

renderer.setAnimationLoop(() => {
  const now = performance.now();
  const rawDt = (now - lastT) / 1000;
  const rdt = clamp(rawDt, 0, 0.05);
  lastT = now;
  ctx.time += rdt;

  autotest.tick(rdt);

  const state = game.state;

  if (state === 'menu') {
    // showcase orbit around the idle player ship
    menuCamA += rdt * 0.22;
    const p = ctx.player.pos;
    camera.position.set(
      p.x + Math.cos(menuCamA) * 15,
      p.y + 3.5 + Math.sin(menuCamA * 0.6) * 2,
      p.z + Math.sin(menuCamA) * 15,
    );
    camera.lookAt(p.x, p.y, p.z);
    camera.rotateY(0.34); // frame the showcase ship right of the menu column
    camera.fov = 60;
    camera.updateProjectionMatrix();
    ctx.player.ship.rotation.y += rdt * 0.25;
    for (const s of ctx.player.model.userData.engines) {
      s.scale.setScalar(1.3 + Math.sin(ctx.time * 6) * 0.2);
    }
    ctx.fx.update(rdt, ctx.time);
    ctx.env.update(rdt, ctx.time);
  } else if (state === 'playing' || state === 'dying') {
    let dt = rdt;
    if (state === 'dying') {
      dt = rdt * 0.3; // slow-mo death
      game.dieT -= rdt;
      if (game.dieT <= 0) game.finishGameOver();
    }
    ctx.dt = dt;
    if (game.pendingUpgrade && state === 'playing' && ctx.enemies.state === 'intermission') {
      game.pendingUpgrade = false;
      showUpgrades();
    }
    game.updateCombo(dt);
    ctx.player.update(dt, ctx.time);
    ctx.enemies.update(dt, ctx.time);
    ctx.proj.update(dt);
    ctx.env.update(dt, ctx.time);
    ctx.fx.update(dt, ctx.time);
    ctx.player.updateCamera(rdt);
    ctx.hud.update(rdt);
  } else if (state === 'gameover' || state === 'paused' || state === 'upgrade') {
    // ambient world only
    ctx.fx.update(rdt * 0.5, ctx.time);
    if (state === 'gameover') {
      ctx.env.update(rdt * 0.2, ctx.time);
      ctx.player.updateCamera(rdt);
    }
  }

  ctx.metrics.frame(rawDt, ctx);
  composer.render();
  ctx.input.endFrame();
});

game.toMenu();
console.log('[neon-void] ready');
