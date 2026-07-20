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
import { rollUpgrades, applyUpgrade } from './upgrades.js';
import { PLAYER_VARIANTS, SKINS } from './ships.js';
import { VARIANT_STATS } from './player.js';

const AUTOTEST = location.search.includes('autotest');
// ?autotest&wave=10 -> the test bot starts right before that wave
const AUTOWAVE = Number(new URLSearchParams(location.search).get('wave') || 0);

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

const game = {
  state: 'menu', // menu | playing | paused | dying | gameover
  score: 0,
  kills: 0,
  combo: 0,
  comboT: 0,
  hi: Number(localStorage.getItem('neonvoid.hi') || 0),
  dieT: 0,
  pendingResume: false,
  pendingUpgrade: false,

  addScore(n) {
    this.score += n;
  },

  registerKill(base, pos = null) {
    this.combo++;
    this.comboT = 4;
    const mult = 1 + 0.25 * Math.min(this.combo - 1, 16);
    const gained = Math.floor(base * mult);
    this.score += gained;
    this.kills++;
    if (this.combo >= 2) ctx.hud.comboPop();
    if (pos) ctx.hud.killPopup(pos, `+${gained}`);
    ctx.player.onKill();
  },

  updateCombo(dt) {
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.combo = 0;
    }
  },

  start() {
    this.score = 0;
    this.kills = 0;
    this.combo = 0;
    this.comboT = 0;
    this.pendingUpgrade = false;
    ctx.fx.reset();
    ctx.proj.reset();
    ctx.enemies.reset();
    ctx.player.reset();
    ctx.env.reset();
    ctx.hud.setWave('-');
    ctx.hud.hideBoss();
    this.state = 'playing';
    ctx.hud.showScreen('none');
    ctx.enemies.startWaves();
    ctx.audio.resume();
    ctx.audio.startMusic();
    ctx.audio.setIntensity(1);
    ctx.hud.banner('作战开始', 'ENGAGE', 1.8);
    if (!AUTOTEST) ctx.input.lock();
  },

  gameOver() {
    if (this.state !== 'playing') return;
    this.state = 'dying';
    this.dieT = 1.7;
    ctx.audio.setIntensity(1);
  },

  finishGameOver() {
    this.state = 'gameover';
    const score = Math.floor(this.score);
    const isNewHi = score > this.hi;
    if (isNewHi) {
      this.hi = score;
      localStorage.setItem('neonvoid.hi', String(score));
    }
    ctx.input.unlock();
    ctx.hud.showGameOver(score, ctx.enemies.wave, this.kills, isNewHi);
    ctx.audio.stopMusic();
  },

  toMenu() {
    this.state = 'menu';
    ctx.input.unlock();
    ctx.audio.stopMusic();
    ctx.audio.laserStop();
    ctx.hud.showScreen('menu');
    ctx.hud.setWarning(false);
    // reset world for the menu showcase
    ctx.fx.reset();
    ctx.proj.reset();
    ctx.enemies.reset();
    ctx.player.reset();
    updateMenuHi();
  },
};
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
const hangarCfg = (() => {
  try { return JSON.parse(localStorage.getItem('neonvoid.cfg') || '{}'); }
  catch { return {}; }
})();
{
  // URL overrides, e.g. ?ship=phantom&skin=violet
  const q = new URLSearchParams(location.search);
  if (q.get('ship')) hangarCfg.ship = q.get('ship');
  if (q.get('skin')) hangarCfg.skin = q.get('skin');
}
if (!PLAYER_VARIANTS.some((v) => v.id === hangarCfg.ship)) hangarCfg.ship = 'interceptor';
if (!SKINS.some((s) => s.id === hangarCfg.skin)) hangarCfg.skin = 'cyan';

function applyHangar() {
  const skin = SKINS.find((s) => s.id === hangarCfg.skin);
  ctx.player.configure(hangarCfg.ship, skin.hex);
  localStorage.setItem('neonvoid.cfg', JSON.stringify(hangarCfg));

  const v = PLAYER_VARIANTS.find((x) => x.id === hangarCfg.ship);
  const st = VARIANT_STATS[v.id];
  $('ship-desc').textContent =
    `${v.desc} · 结构 ${st.hp} · 护盾 ${st.shield} · 速度 ${Math.round(st.speed * 100)}% · 火力 ${Math.round(st.dmg * 100)}%`;
  for (const b of document.querySelectorAll('.ship-btn')) {
    b.classList.toggle('active', b.dataset.id === hangarCfg.ship);
  }
  for (const b of document.querySelectorAll('.skin-btn')) {
    b.classList.toggle('active', b.dataset.id === hangarCfg.skin);
  }
}

for (const v of PLAYER_VARIANTS) {
  const b = document.createElement('button');
  b.className = 'ship-btn';
  b.dataset.id = v.id;
  b.textContent = v.name;
  b.addEventListener('click', () => {
    hangarCfg.ship = v.id;
    ctx.audio.tone({ type: 'square', f0: 620, f1: 880, dur: 0.06, vol: 0.06 });
    applyHangar();
  });
  $('ship-sel').appendChild(b);
}
for (const s of SKINS) {
  const b = document.createElement('button');
  b.className = 'skin-btn';
  b.dataset.id = s.id;
  b.title = s.name;
  b.style.setProperty('--sw', `#${s.hex.toString(16).padStart(6, '0')}`);
  b.addEventListener('click', () => {
    hangarCfg.skin = s.id;
    ctx.audio.tone({ type: 'square', f0: 760, f1: 990, dur: 0.06, vol: 0.06 });
    applyHangar();
  });
  $('skin-sel').appendChild(b);
}
applyHangar();

$('btn-start').addEventListener('click', () => { ctx.audio.resume(); game.start(); });
$('btn-retry').addEventListener('click', () => { ctx.audio.resume(); game.start(); });
$('btn-menu').addEventListener('click', () => game.toMenu());
$('btn-quit').addEventListener('click', () => game.toMenu());
$('btn-resume').addEventListener('click', () => {
  game.pendingResume = true;
  ctx.input.lock();
});

ctx.input.onLockChange = (locked) => {
  if (!locked && game.state === 'playing' && !AUTOTEST) {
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
function showUpgrades() {
  const picks = rollUpgrades(ctx.player, 3);
  if (picks.length === 0) return;
  if (AUTOTEST) {
    applyUpgrade(ctx.player, picks[0]);
    console.log(`[autotest] upgrade: ${picks[0].id}`);
    return;
  }
  game.state = 'upgrade';
  ctx.audio.laserStop();
  ctx.audio.upgradeShow();
  ctx.input.unlock();
  const wrap = ctx.hud.el.upgradeCards;
  wrap.innerHTML = '';
  for (const up of picks) {
    const stack = ctx.player.upStacks[up.id] || 0;
    const card = document.createElement('div');
    card.className = 'up-card';
    card.innerHTML = `<span class="up-icon">${up.icon}</span>` +
      `<div class="up-name">${up.name}</div>` +
      `<div class="up-desc">${up.desc}</div>` +
      `<div class="up-stack">${stack > 0 ? `已装备 ${stack}/${up.max}` : `可叠加 ${up.max} 层`}</div>`;
    card.addEventListener('click', () => {
      if (game.state !== 'upgrade') return;
      applyUpgrade(ctx.player, up);
      ctx.audio.upgradeSelect();
      ctx.hud.toast(`${up.name} 已装备`, 0x00f6ff);
      game.state = 'playing';
      ctx.hud.showScreen('none');
      ctx.input.lock();
    });
    wrap.appendChild(card);
  }
  ctx.hud.showScreen('upgrade');
}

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
let autoT = 0;
const _av = new THREE.Vector3();
function autotestTick(dt) {
  autoT += dt;
  if (game.state === 'menu' && autoT > 0.5) {
    game.start();
    if (AUTOWAVE > 1) {
      ctx.enemies.wave = AUTOWAVE - 1;
      ctx.enemies.stateT = 0.5;
    }
    console.log('[autotest] started');
  }
  if (game.state === 'playing') {
    // closed-loop bot: steer toward the nearest enemy and hold fire
    ctx.input.buttons.add(0);
    const e = ctx.enemies.nearestTo(ctx.player.pos, 2000);
    if (e) {
      _av.copy(e.pos).applyMatrix4(camera.matrixWorldInverse);
      const yawErr = Math.atan2(_av.x, -_av.z);
      const pitchErr = Math.atan2(_av.y, -_av.z);
      ctx.input.dx += clamp(yawErr, -1, 1) * 55;
      ctx.input.dy += clamp(-pitchErr, -1, 1) * 55;
      const d = e.pos.distanceTo(ctx.player.pos);
      if (d > 120) ctx.input.keys.add('KeyW'); else ctx.input.keys.delete('KeyW');
    }
    // pop flares whenever a hostile missile is inbound
    if (ctx.player.flareCd <= 0 && ctx.proj.nearestHostileMissile(ctx.player.pos, 350)) {
      ctx.input.justKeys.add('KeyC');
      console.log('[autotest] flare deployed');
    }
  }
  if (Math.floor(autoT * 10) % 20 === 0 && Math.floor(autoT * 10) !== lastLog) {
    lastLog = Math.floor(autoT * 10);
    console.log(`[autotest] t=${autoT.toFixed(1)} state=${game.state} wave=${ctx.enemies.wave} alive=${ctx.enemies.aliveCount()} bullets=${ctx.proj.n} particles=${ctx.fx.n} score=${Math.floor(game.score)} kills=${game.kills} hp=${Math.floor(ctx.player.hp)}`);
  }
}
let lastLog = -1;
if (AUTOTEST) {
  // pointer lock is unavailable headless: route mouse deltas straight in
  Object.defineProperty(ctx.input, 'locked', { get: () => true });
}

/* ---------------- main loop ---------------- */
let lastT = performance.now();
let menuCamA = 0;

renderer.setAnimationLoop(() => {
  const now = performance.now();
  const rdt = clamp((now - lastT) / 1000, 0, 0.05);
  lastT = now;
  ctx.time += rdt;

  if (AUTOTEST) autotestTick(rdt);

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

  composer.render();
  ctx.input.endFrame();
});

game.toMenu();
console.log('[neon-void] ready');
