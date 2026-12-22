import { registerSW } from 'virtual:pwa-register';
import '@fontsource/noto-sans-sc/chinese-simplified-400.css';
import '@fontsource/noto-sans-sc/chinese-simplified-700.css';
import * as THREE from 'three';
import { AudioSys } from './audio.js';
import { AutotestController } from './autotest.js';
import { CHAPTERS } from './chapters.js';
import { Companion } from './companion.js';
import {
  companionConceptLabel,
  getCompanionModePresentation,
} from './companion-identity.js';
import { type ControlMode, detectDefaultMode, loadControlMode, saveControlMode } from './control-mode.js';
import { DesktopCompanionSelector } from './desktop-companion-selector.js';
import { Effects } from './effects.js';
import { EnemyManager } from './enemies';
import { Environment } from './environment.js';
import { sanitizeFeedback, submitFeedback } from './feedback.js';
import { GameSession } from './game-session.js';
import { createHangar } from './hangar.js';
import { HUD } from './hud';
import { Input } from './input.js';
import {
  fetchLeaderboard,
  loadPlayerName,
  sanitizeScore,
  savePlayerName,
  submitScore,
} from './leaderboard';
import { RuntimeMetrics } from './metrics.js';
import { setupNeonCursor } from './neon-cursor.js';
import { Player } from './player';
import { addRunScore, loadMeta, newlyUnlocked, saveMeta, UNLOCK_ALL } from './progression';
import { Projectiles } from './projectiles';
import { createRenderPipeline } from './render-pipeline.js';
import { parseRuntimeOptions } from './runtime-options.js';
import {
  clampEffectIntensity,
  clampSensitivity,
  clampTouchButtonOpacity,
  clampTouchButtonScale,
  defaultSettings,
  detectDefaultQuality,
  loadSettings,
  saveSettings,
  THEME_DEFAULT,
  THEME_LEVELS,
} from './settings';
import { BOSS_KINDS, PLAYER_VARIANTS, SKINS, setShipPreview } from './ships.js';
import { setupStory } from './story.js';
import { TouchControls } from './touch-controls.js';
import type { PlayerWeapon } from './types/entities';
import type { RuntimeContext } from './types/runtime';
import type { CompanionMode, QualityLevel, ThemeLevel, TouchHand } from './types/settings';
import { createUpgradePresenter } from './upgrade-screen.js';
import { clamp } from './utils.js';

registerSW({ immediate: true });

if (import.meta.env.MODE === 'github-pages') {
  for (const id of ['btn-wishpool', 'btn-leaderboard', 'go-upload-box', 'vo-upload-box']) {
    document.getElementById(id)?.style.setProperty('display', 'none');
  }
}

const runtime = parseRuntimeOptions(location.search);

/* ---------------- device profile, settings & meta progression ---------------- */
const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
const finePointer = window.matchMedia?.('(pointer: fine)').matches ?? false;
const settings = loadSettings(
  localStorage,
  defaultSettings(detectDefaultQuality({ coarsePointer })),
);
// first run migrates the legacy high score into the lifetime total
let metaState = loadMeta(localStorage, {
  legacyHighScore: Number(localStorage.getItem('neonvoid.hi') || 0),
});
saveMeta(localStorage, metaState);

/* ---------------- renderer ---------------- */
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.domElement.className = 'game';
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020309);
scene.fog = new THREE.FogExp2(0x050614, 0.00055);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 9000);

/* Render pipeline: post-processing (bloom + tone-map) on ultra quality, direct
 * canvas render on low/high dark themes, plus WebGL context-loss recovery. See
 * src/render-pipeline.js — extracted from this file to keep wiring readable. */
const renderPipeline = createRenderPipeline({ renderer, scene, camera, settings });
renderPipeline.init();
renderPipeline.attachContextHandlers();

/* ---------------- game context ---------------- */
// Built incrementally (game/systems construct against `ctx` before it is fully
// populated), so we assert the partial literal as RuntimeContext. The still-.js
// modules assigned below (fx/env/audio/input) keep `any`; player/enemies/proj/
// hud are the migrated classes.
const ctx = {
  renderer, scene, camera,
  get composer() { return renderPipeline.composer; },
  settings,
  runtime,
  pipeline: renderPipeline,
  time: 0, dt: 0,
} as RuntimeContext;
ctx.metrics = new RuntimeMetrics({ enabled: runtime.metrics, onAutoDownshift: () => renderPipeline.stepDownPixelRatio() });
let controlMode = loadControlMode(localStorage, detectDefaultMode({
  coarsePointer,
  finePointer,
  hasTouch: (navigator.maxTouchPoints ?? 0) > 0,
}));
const game = new GameSession(ctx, {
  storage: localStorage,
  autoTest: runtime.autotest,
  onMenuHighScore: updateMenuHi,
  onGameOver: handleGameOver,
  onVictory: handleVictory,
  shouldLockPointer: () => controlMode === 'desktop',
});
ctx.game = game;

/* ---------------- systems ---------------- */
ctx.input = new Input(renderer.domElement, () => game.state === 'playing');
// Neon follow-cursor for UI screens (no-op on touch / while pointer-locked).
setupNeonCursor(document, () => ctx.input.locked);
ctx.audio = new AudioSys();
ctx.fx = new Effects(ctx);
ctx.env = new Environment(ctx);
renderPipeline.attachResizeHandlers(() => ctx.env.syncBlackHoleQuality());
scene.onBeforeRender = () => {
  if (settings.quality === 'ultra' && renderPipeline.composer) ctx.env.projectBlackHole();
};
// Apply the persisted visual-effect settings once the world + pipeline exist;
// the black-hole jet in particular defaults on and is only enabled here.
applyEffectSettings();
ctx.proj = new Projectiles(ctx);
ctx.enemies = new EnemyManager(ctx);
ctx.player = new Player(ctx);
ctx.hud = new HUD(ctx);
ctx.companion = new Companion(ctx);
ctx.enemies.reset();

/* ---------------- story mode (visual-novel overlay) ---------------- */
// 默认开启：新玩家首次进入播放可跳过的序章，之后直接进战斗（不拖沓）。
// e2e / autotest 下强制关闭，避免序章挡住自动化流程。?story 仍可显式覆盖。
const storyEnabled = runtime.story ?? !(runtime.e2e || runtime.autotest);
const story = setupStory(ctx, game, { enabled: storyEnabled, getControlMode: () => controlMode });
ctx.story = story;

/* ---------------- companion (story-mode companion) ---------------- */
// Story mode spawns a friendly AI companion that fights alongside the player.
// We hook start/toMenu so the companion follows the run lifecycle and resets
// cleanly back to the menu. Non-story runs never spawn it.
const _origStart = game.start.bind(game);
// Forward the full signature (incl. opts carrying { waves, banner }) so callers
// like the interactive prologue's game.start(1, { waves:false, banner:false })
// keep their intent. Without forwarding opts, real waves would start mid-tutorial.
game.start = (startWave?: number, opts?: { waves?: boolean; banner?: boolean }) => {
  _origStart(startWave, opts);
  setShipPreview(ctx.player.model!, false);
  if (ctx.companion && story?.enabled) ctx.companion.spawn();
};
const _origToMenu = game.toMenu.bind(game);
game.toMenu = () => {
  story.cancelPrologue();
  if (ctx.companion) ctx.companion.reset();
  _origToMenu();
};
const _origFinishGameOver = game.finishGameOver.bind(game);
game.finishGameOver = () => {
  story.cancelPrologue();
  if (ctx.companion) ctx.companion.reset();
  _origFinishGameOver();
};

/* ---------------- ui wiring ---------------- */
/** @returns {HTMLElement|null} */
const $ = (id: string): HTMLElement | null => document.getElementById(id);

function updateMenuHi() {
  const parts = [];
  if (game.hi > 0) parts.push(`最高纪录 ${game.hi}`);
  if (metaState.totalScore > 0) parts.push(`累计得分 ${metaState.totalScore.toLocaleString('zh-CN')}`);
  $('menu-hi')!.textContent = parts.join(' · ');
  $('ui-hi')!.textContent = String(game.hi);
}
updateMenuHi();
$('mission-copy')!.textContent = '边境航标一夜失联。选择单人挑战，或与 XINGYU AI 一同追踪土星背面的神秘信号。';
$('story-companion-copy')!.textContent = '与 XINGYU AI 并肩 · 同一记忆，三种性格';

/* ---------------- hangar: 独立机库 screen（机型预览 + 浏览 + 被动改装 + 预设）------------ */
const hangar = createHangar(ctx, {
  storage: localStorage,
  search: location.search,
  getTotalScore: () => metaState.totalScore,
});

// 菜单第一按钮是「剧情模式」(btn-start-story, 带僚机)，第二是「挑战模式」
// (btn-start, 无队友)。forceStory 决定本次开局是否进入剧情：剧情模式 → 播放
// 序章并生成僚机；挑战模式 → 普通模式、无僚机。两路都先设置 story.enabled，
// 僚机只在 story.enabled 为真时生成。startWave 来自章节地图，挑战模式强制从 1 连打。
function startGame(forceStory: boolean = false, startWave = 1) {
  ctx.audio.resume();
  // 把机库装配的被动改装层注入玩家（player.reset() 会叠加在机型基准之上）。
  ctx.player.applyLoadoutPassive(hangar.getActiveLoadout().passive);
  if (story) {
    story.enabled = forceStory;
    if (runtime && typeof runtime === 'object') runtime.story = forceStory;
    if (forceStory) story.setFinalChapter(forceStory);
  }
  if (story?.enabled) {
    story.playPrologue(startWave <= 1, () => {
      game.start(startWave);
      story.playChapterIntro(startWave);
    });
  } else {
    game.start(1);
  }
}
$('btn-start')!.addEventListener('click', () => startGame(false));
$('btn-start-story')!.addEventListener('click', () => startGame(true));
$('btn-rewatch')?.addEventListener('click', () => {
  ctx.audio.resume();
  if (story) {
    // 临时开启剧情以重看序章/操作教学，结束后回到菜单（不进入战斗）。
    story.enabled = true;
    story.playPrologue(true, () => {}, { toMenu: true, force: true });
  }
});
// 教学进行中可随时跳过，直接进第 1 波。
$('btn-skip-prologue')?.addEventListener('click', () => story?.skipPrologue());
// 关卡选择目录内「重玩序章教学」：强制重跑互动教学，结束回菜单。
$('btn-replay-prologue')?.addEventListener('click', () => {
  ctx.audio.resume();
  if (story) {
    story.enabled = true;
    story.playPrologue(true, () => {}, { toMenu: true, force: true });
  }
});
$('btn-hub-continue')?.addEventListener('click', () => {
  // 继续后回到战斗循环，主循环会接着弹出升级（pendingUpgrade 仍为真）。
  game.state = 'playing';
});
function retryRun() {
  ctx.audio.resume();
  game.start();
}
$('btn-retry')!.addEventListener('click', retryRun);
$('vo-retry')!.addEventListener('click', retryRun);
$('vo-menu')!.addEventListener('click', () => game.toMenu());

// 章节地图：动态生成卡片，点选即从该章起始波次开局（仅剧情模式）。
function buildChapterMap() {
  const map = $('chapter-grid');
  if (!map) return;
  map.innerHTML = '';
  for (const ch of CHAPTERS) {
    // 卡片本体改为可聚焦的 div：窄屏下点按聚焦（:focus-within）即展开详情，
    // 「进入」作为独立按钮承载开始游戏的点击，避免整卡点击与展开行为冲突。
    const card = document.createElement('div');
    card.className = 'chapter-card';
    card.tabIndex = 0;
    card.innerHTML =
      `<span class="chapter-title">${ch.title}</span>` +
      `<span class="chapter-blurb">${ch.blurb}</span>` +
      `<span class="chapter-preview">` +
        `<span class="chapter-waves">第 ${ch.startWave}–${ch.endWave} 波</span>` +
        `<span class="chapter-boss">BOSS · ${BOSS_KINDS[ch.bossKind]?.name ?? ''}</span>` +
      `</span>` +
      `<button type="button" class="chapter-go">进入 ▸</button>`;
    const go = card.querySelector('.chapter-go') as HTMLButtonElement;
    go.addEventListener('click', (event) => {
      event.stopPropagation();
      startGame(true, ch.startWave);
    });
    map.appendChild(card);
  }
}
buildChapterMap();

$('btn-chapter-select')!.addEventListener('click', () => ctx.hud.showScreen('chapter'));
$('btn-chapter-back')!.addEventListener('click', () => ctx.hud.showScreen('menu'));
// 机库：进入时启动 3D 预览并刷新解锁/滑块；离开即停预览省 GPU。
function enterHangar(crew: boolean) {
  ctx.audio.resume();
  hangar.refresh();
  ctx.hud.showScreen('hangar');
  if (crew) hangar.openCrewRoom();
  else hangar.preview?.start();
}
$('btn-hangar')!.addEventListener('click', () => enterHangar(false));
$('btn-call-crew')!.addEventListener('click', () => enterHangar(true));
$('btn-hangar-back')!.addEventListener('click', () => {
  hangar.preview?.stop();
  ctx.hud.showScreen('menu');
});
$('btn-menu')!.addEventListener('click', () => game.toMenu());
$('btn-quit')!.addEventListener('click', () => game.toMenu());
$('btn-resume')!.addEventListener('click', () => {
  if (controlMode === 'touch') {
    resumeGame();
  } else {
    game.pendingResume = true;
    ctx.input.lock();
  }
});

function pauseGame() {
  if (game.state !== 'playing') return;
  game.state = 'paused';
  ctx.audio.laserStop();
  ctx.hud.showScreen('pause');
}

function resumeGame() {
  if (game.state !== 'paused') return;
  game.pendingResume = false;
  game.state = 'playing';
  ctx.hud.showScreen('none');
}

ctx.input.onLockChange = (locked: boolean) => {
  if (!locked && game.state === 'playing' && !runtime.autotest && controlMode === 'desktop') {
    pauseGame();
  } else if (locked && game.state === 'paused') {
    resumeGame();
  }
};

/* ---------------- meta progression: accumulate score, surface unlocks ---------------- */
function unlockDisplayName({ kind, id }: { kind: 'ship' | 'skin'; id: string }) {
  const list = kind === 'ship' ? PLAYER_VARIANTS : SKINS;
  const item = list.find((entry) => entry.id === id);
  if (!item) return '';
  return kind === 'ship' ? `机体「${item.name}」` : `涂装「${item.name}」`;
}

function showMissionResult(prefix: 'go' | 'vo') {
  const line = $(`${prefix}-flavor`)!;
  line.dataset.original ??= line.textContent ?? '';
  const { bestCombo, comboTarget } = game;
  const result = bestCombo >= comboTarget ? '★ 任务完成' : `今日目标 ${comboTarget} 连击`;
  line.textContent = comboTarget ? `${result} · 本局最高 ${bestCombo} 连击` : line.dataset.original;
}

function handleGameOver(score: number) {
  showMissionResult('go');
  const before = metaState.totalScore;
  metaState = addRunScore(metaState, score);
  saveMeta(localStorage, metaState);
  hangar.refresh();
  $('go-total')!.textContent = metaState.totalScore.toLocaleString('zh-CN');
  // 调试期 UNLOCK_ALL 全解锁时，不再提示「新解锁」（本来就都开着）
  const names = !UNLOCK_ALL
    ? newlyUnlocked(before, metaState.totalScore).map(unlockDisplayName).filter(Boolean)
    : [];
  $('go-unlocks')!.textContent = names.length > 0 ? `★ 新解锁：${names.join('、')} ★` : '';
  $('go-unlocks')!.classList.toggle('hidden', names.length === 0);
  if (story) story.playEpilogue();
  resetUploadUi(score);
}

function handleVictory(score: number) {
  showMissionResult('vo');
  const before = metaState.totalScore;
  metaState = addRunScore(metaState, score);
  saveMeta(localStorage, metaState);
  hangar.refresh();
  $('vo-total')!.textContent = metaState.totalScore.toLocaleString('zh-CN');
  const names = !UNLOCK_ALL
    ? newlyUnlocked(before, metaState.totalScore).map(unlockDisplayName).filter(Boolean)
    : [];
  $('vo-unlocks')!.textContent = names.length > 0 ? `★ 新解锁：${names.join('、')} ★` : '';
  $('vo-unlocks')!.classList.toggle('hidden', names.length === 0);
  resetUploadUi(score, 'vo');
}

/* ---------------- leaderboard: score upload on the game-over screen ---------------- */
let uploadBusy = false;
let uploadScore = 0;

function resetUploadUi(score: number, prefix = 'go') {
  uploadScore = sanitizeScore(score) ?? 0;
  uploadBusy = false;
  const status = $(`${prefix}-upload-status`)!;
  status.textContent = uploadScore > 0 ? '' : '得分为 0，本局无法上传';
  status.className = 'dim';
  ($(`${prefix}-upload-name`)! as HTMLInputElement).value = loadPlayerName(localStorage);
  ($(`${prefix}-upload-btn`)! as HTMLButtonElement).disabled = uploadScore <= 0;
  $(`${prefix}-upload-btn`)!.textContent = '上传成绩';
}

async function uploadRunScore(prefix = 'go') {
  if (uploadBusy || uploadScore <= 0) return;
  const status = $(`${prefix}-upload-status`)!;
  const name = ($(`${prefix}-upload-name`)! as HTMLInputElement).value.trim();
  if (!name) {
    status.textContent = '请先输入昵称';
    status.className = 'err';
    return;
  }
  uploadBusy = true;
  ($(`${prefix}-upload-btn`)! as HTMLButtonElement).disabled = true;
  status.textContent = '上传中…';
  status.className = 'dim';
  try {
    savePlayerName(localStorage, name);
    const { rank, total } = await submitScore({ name, score: uploadScore });
    status.textContent = rank
      ? `上传成功 · 当前第 ${rank} 名${total ? ` / 共 ${total} 条` : ''}`
      : '上传成功';
    status.className = 'ok';
    $(`${prefix}-upload-btn`)!.textContent = '已上传';
  } catch {
    // network or API failure: report it and let the player retry
    status.textContent = '上传失败，请检查网络后重试';
    status.className = 'err';
    uploadBusy = false;
    ($(`${prefix}-upload-btn`)! as HTMLButtonElement).disabled = false;
  }
}
$('go-upload-btn')!.addEventListener('click', () => uploadRunScore('go'));
$('vo-upload-btn')!.addEventListener('click', () => uploadRunScore('vo'));

/* ---------------- leaderboard: top-20 screen from the menu ---------------- */
function openLeaderboard() {
  ctx.hud.showScreen('leaderboard');
  const status = $('lb-status')!;
  const list = $('lb-list')!;
  status.textContent = '正在加载…';
  list.innerHTML = '';
  fetchLeaderboard({ limit: 20 })
    .then((entries) => {
      if (ctx.hud.current !== 'leaderboard') return;
      if (entries.length === 0) {
        status.textContent = '暂无成绩，快来抢占头名！';
        return;
      }
      status.textContent = '';
      for (const [i, entry] of entries.entries()) {
        const li = document.createElement('li');
        const rank = document.createElement('span');
        rank.className = 'lb-rank';
        rank.textContent = String(i + 1);
        const name = document.createElement('span');
        name.className = 'lb-name';
        name.textContent = entry.name;
        const score = document.createElement('span');
        score.className = 'lb-score';
        score.textContent = entry.score.toLocaleString('zh-CN');
        li.append(rank, name, score);
        list.appendChild(li);
      }
    })
    .catch(() => {
      if (ctx.hud.current !== 'leaderboard') return;
      status.textContent = '排行榜加载失败，请稍后再试';
    });
}
$('btn-leaderboard')!.addEventListener('click', openLeaderboard);
$('btn-lb-back')!.addEventListener('click', () => ctx.hud.showScreen('menu'));

/* ---------------- wish pool: collect feedback from the menu ---------------- */
let wishBusy = false;

function openWishpool() {
  ctx.hud.showScreen('wishpool');
  const status = $('wp-status')!;
  status.textContent = '';
  status.className = 'dim';
  ($('btn-wp-submit')! as HTMLButtonElement).disabled = false;
  $('btn-wp-submit')!.textContent = '投 入 虚 空';
  ($('wp-text')! as HTMLTextAreaElement).value = '';
  $('wp-text')!.focus();
}

async function submitWish() {
  if (wishBusy) return;
  const status = $('wp-status')!;
  const text = ($('wp-text')! as HTMLTextAreaElement).value;
  if (!sanitizeFeedback(text)) {
    status.textContent = '说点什么再投吧';
    status.className = 'err';
    return;
  }
  wishBusy = true;
  ($('btn-wp-submit')! as HTMLButtonElement).disabled = true;
  status.textContent = '投入中…';
  status.className = 'dim';
  try {
    await submitFeedback({ text });
    status.textContent = '已投入虚空 · 感谢你的声音';
    status.className = 'ok';
    $('btn-wp-submit')!.textContent = '已投入';
    ($('wp-text')! as HTMLTextAreaElement).value = '';
  } catch {
    // network or API failure: report it and let the player retry
    status.textContent = '投入失败，请检查网络后重试';
    status.className = 'err';
    wishBusy = false;
    ($('btn-wp-submit')! as HTMLButtonElement).disabled = false;
  }
}
$('btn-wishpool')!.addEventListener('click', openWishpool);
$('btn-wp-back')!.addEventListener('click', () => ctx.hud.showScreen('menu'));
$('btn-wp-submit')!.addEventListener('click', submitWish);

/* ---------------- settings screen (menu & pause) ---------------- */
let settingsReturn = 'menu';

function syncSettingsUi() {
  ($('set-sens')! as HTMLInputElement).value = String(settings.sensitivity);
  $('set-sens-val')!.textContent = `${Number(settings.sensitivity.toFixed(2))}x`;
  ($('set-touch-size')! as HTMLInputElement).value = String(settings.touchButtonScale);
  $('set-touch-size-val')!.textContent = `${Math.round(settings.touchButtonScale * 100)}%`;
  ($('set-touch-opacity')! as HTMLInputElement).value = String(settings.touchButtonOpacity);
  $('set-touch-opacity-val')!.textContent = `${Math.round(settings.touchButtonOpacity * 100)}%`;
  const fire = $('set-fire')!;
  fire.textContent = settings.alwaysFire ? '开' : '关';
  fire.classList.toggle('on', settings.alwaysFire);
  for (const button of document.querySelectorAll<HTMLButtonElement>('.seg-btn')) {
    button.classList.toggle('active', button.dataset.quality === settings.quality);
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('.companion-mode-btn')) {
    const mode = button.dataset.companionMode as CompanionMode;
    button.classList.toggle('active', button.dataset.companionMode === settings.companionMode);
    button.textContent = getCompanionModePresentation(mode).optionLabel;
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('.touch-hand-btn')) {
    button.classList.toggle('active', button.dataset.touchHand === settings.touchHand);
  }
  const companionNote = $('companion-mode-note');
  const presentation = getCompanionModePresentation(settings.companionMode);
  if (companionNote) companionNote.textContent = presentation.description;
  const conceptLabel = $('companion-concept-label');
  if (conceptLabel) conceptLabel.textContent = companionConceptLabel();
  // Visual-effect toggles + intensity sliders (independent of the quality tier).
  const fx = settings.effects;
  const sunGlareBtn = $('set-sun-glare')!;
  sunGlareBtn.textContent = fx.sunGlare ? '开' : '关';
  sunGlareBtn.classList.toggle('on', fx.sunGlare);
  ($('set-sun-glare-int')! as HTMLInputElement).value = String(fx.sunGlareIntensity);
  $('set-sun-glare-int-val')!.textContent = `${Math.round(fx.sunGlareIntensity * 100)}%`;
  $('row-sun-glare-int')!.classList.toggle('hidden', !fx.sunGlare);
  const saturnBtn = $('set-saturn')!;
  saturnBtn.textContent = fx.saturnLighting ? '开' : '关';
  saturnBtn.classList.toggle('on', fx.saturnLighting);
  const jetBtn = $('set-jet')!;
  jetBtn.textContent = fx.blackHoleJet ? '开' : '关';
  jetBtn.classList.toggle('on', fx.blackHoleJet);
  ($('set-jet-int')! as HTMLInputElement).value = String(fx.blackHoleJetIntensity);
  $('set-jet-int-val')!.textContent = `${Math.round(fx.blackHoleJetIntensity * 100)}%`;
  $('row-jet-int')!.classList.toggle('hidden', !fx.blackHoleJet);
  const bloomBtn = $('set-bloom')!;
  bloomBtn.textContent = fx.bloom ? '开' : '关';
  bloomBtn.classList.toggle('on', fx.bloom);
}

function openSettings(from: string) {
  settingsReturn = from;
  syncSettingsUi();
  ctx.hud.showScreen('settings');
}

$('btn-settings')!.addEventListener('click', () => openSettings('menu'));
$('btn-settings-pause')!.addEventListener('click', () => openSettings('pause'));
$('btn-settings-back')!.addEventListener('click', () => ctx.hud.showScreen(settingsReturn));

/* settings tabs: switch the visible panel, keeping the last opened tab so the
 * pause menu can resume where the player left off. */
function activateSettingsTab(tab: string) {
  for (const button of document.querySelectorAll<HTMLButtonElement>('.settings-tab')) {
    const active = button.dataset.tab === tab;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  }
  for (const panel of document.querySelectorAll<HTMLElement>('.settings-panel')) {
    panel.classList.toggle('hidden', panel.dataset.panel !== tab);
  }
}
for (const button of document.querySelectorAll<HTMLButtonElement>('.settings-tab')) {
  button.addEventListener('click', () => activateSettingsTab(button.dataset.tab!));
}

$('set-sens')!.addEventListener('input', () => {
  settings.sensitivity = clampSensitivity(($('set-sens')! as HTMLInputElement).value);
  saveSettings(localStorage, settings);
  $('set-sens-val')!.textContent = `${Number(settings.sensitivity.toFixed(2))}x`;
});

$('set-fire')!.addEventListener('click', () => {
  settings.alwaysFire = !settings.alwaysFire;
  ctx.audio.tone({ type: 'square', f0: 620, f1: 880, dur: 0.06, vol: 0.06 });
  saveSettings(localStorage, settings);
  syncSettingsUi();
});

for (const button of document.querySelectorAll<HTMLButtonElement>('.seg-btn')) {
  button.addEventListener('click', () => {
    if (settings.quality === button.dataset.quality) return;
    settings.quality = button.dataset.quality as QualityLevel;
    ctx.audio.tone({ type: 'square', f0: 620, f1: 880, dur: 0.06, vol: 0.06 });
    renderPipeline.setQuality(settings.quality);
    ctx.env.syncBlackHoleQuality();
    ctx.env.syncBackdrop();
    saveSettings(localStorage, settings);
    syncSettingsUi();
  });
}

function applyCompanionMode(mode: CompanionMode, announce = true): void {
  if (settings.companionMode === mode) return;
  settings.companionMode = mode;
  ctx.audio.tone({ type: 'square', f0: 720, f1: 1040, dur: 0.08, vol: 0.06 });
  saveSettings(localStorage, settings);
  syncSettingsUi();
  ctx.companion?.setMode(mode, { announce });
}

for (const button of document.querySelectorAll<HTMLButtonElement>('.companion-mode-btn')) {
  button.addEventListener('click', () => {
    applyCompanionMode(button.dataset.companionMode as CompanionMode);
  });
}

/* ---------------- control mode: desktop keyboard/mouse vs touch overlay ---------------- */
const touch = new TouchControls(ctx, {
  onPause: pauseGame,
  onCompanionMode: (mode) => applyCompanionMode(mode),
  settings,
});

// Desktop keyboard/mouse gets the same in-combat incarnation switching: a HUD
// chip shows the current mode, tap F cycles, holding F opens the 1/2/3 picker
// (time slows like the touch radial menu). Only built once; the chip follows
// #hud visibility so it disappears with the rest of the HUD.
const deskAI = new DesktopCompanionSelector(ctx, document, settings, (mode) => applyCompanionMode(mode));
deskAI.build($('hud')!);

// Push the independent visual-effect settings to the world + render pipeline.
// Called on init and whenever an effect control changes; the environment also
// re-reads Saturn lighting live each frame as a safety net.
function applyEffectSettings() {
  const fx = settings.effects;
  ctx.env.setSaturnLighting(fx.saturnLighting);
  ctx.env.setBlackHoleJet(fx.blackHoleJet, fx.blackHoleJetIntensity);
  renderPipeline.setBloom(fx.bloom);
}

type EffectToggleKey = 'sunGlare' | 'saturnLighting' | 'blackHoleJet' | 'bloom';
function wireEffectToggle(id: string, key: EffectToggleKey) {
  $(id)!.addEventListener('click', () => {
    settings.effects[key] = !settings.effects[key];
    ctx.audio.tone({ type: 'square', f0: 620, f1: 880, dur: 0.06, vol: 0.06 });
    saveSettings(localStorage, settings);
    syncSettingsUi();
    applyEffectSettings();
  });
}

wireEffectToggle('set-sun-glare', 'sunGlare');
wireEffectToggle('set-saturn', 'saturnLighting');
wireEffectToggle('set-jet', 'blackHoleJet');
wireEffectToggle('set-bloom', 'bloom');

$('set-sun-glare-int')!.addEventListener('input', () => {
  settings.effects.sunGlareIntensity = clampEffectIntensity(
    ($('set-sun-glare-int')! as HTMLInputElement).value,
  );
  $('set-sun-glare-int-val')!.textContent = `${Math.round(settings.effects.sunGlareIntensity * 100)}%`;
  saveSettings(localStorage, settings);
});
$('set-jet-int')!.addEventListener('input', () => {
  settings.effects.blackHoleJetIntensity = clampEffectIntensity(
    ($('set-jet-int')! as HTMLInputElement).value,
  );
  $('set-jet-int-val')!.textContent = `${Math.round(settings.effects.blackHoleJetIntensity * 100)}%`;
  saveSettings(localStorage, settings);
  applyEffectSettings();
});

function persistTouchPreferences(): void {
  touch.applyPreferences();
  saveSettings(localStorage, settings);
  syncSettingsUi();
}

for (const button of document.querySelectorAll<HTMLButtonElement>('.touch-hand-btn')) {
  button.addEventListener('click', () => {
    settings.touchHand = button.dataset.touchHand as TouchHand;
    ctx.audio.tone({ type: 'square', f0: 620, f1: 880, dur: 0.06, vol: 0.06 });
    persistTouchPreferences();
  });
}

$('set-touch-size')!.addEventListener('input', () => {
  settings.touchButtonScale = clampTouchButtonScale(
    ($('set-touch-size')! as HTMLInputElement).value,
  );
  persistTouchPreferences();
});

$('set-touch-opacity')!.addEventListener('input', () => {
  settings.touchButtonOpacity = clampTouchButtonOpacity(
    ($('set-touch-opacity')! as HTMLInputElement).value,
  );
  persistTouchPreferences();
});

function applyControlMode(mode: ControlMode) {
  controlMode = mode;
  saveControlMode(localStorage, mode);
  document.body.classList.toggle('touch-mode', mode === 'touch');
  if (mode === 'touch') touch.enable();
  else touch.disable();
  for (const button of document.querySelectorAll<HTMLButtonElement>('.mode-btn')) {
    button.classList.toggle('active', button.dataset.mode === mode);
  }
}

for (const button of document.querySelectorAll<HTMLButtonElement>('.mode-btn')) {
  button.addEventListener('click', () => {
    ctx.audio.tone({ type: 'square', f0: 620, f1: 880, dur: 0.06, vol: 0.06 });
    applyControlMode(button.dataset.mode as ControlMode);
  });
}
applyControlMode(controlMode);

/* ---------------- theme: global dark/light toggle (neon dark ↔ pure white) ----------------
 * The light palette lives in style.css under :root[data-theme="light"] (white
 * surfaces + black line borders for the DOM UI). The 3D world gets a true
 * e-ink treatment via renderPipeline.setWorldTheme: a post ink pass converts the
 * still-neon-on-dark scene to ink-on-paper (dark -> paper, bright neon -> ink),
 * with bloom disabled so it never whitewashes. Dark theme is untouched. */
function applyTheme(theme: string) {
  settings.theme = (THEME_LEVELS.includes(theme) ? theme : THEME_DEFAULT) as ThemeLevel;
  document.documentElement.dataset.theme = settings.theme;
  renderPipeline.setWorldTheme(settings.theme);
  ctx.env.syncBackdrop();
  for (const button of document.querySelectorAll<HTMLButtonElement>('.theme-btn')) {
    button.classList.toggle('active', button.dataset.theme === settings.theme);
  }
}

for (const button of document.querySelectorAll<HTMLButtonElement>('.theme-btn')) {
  button.addEventListener('click', () => {
    ctx.audio.tone({ type: 'square', f0: 620, f1: 880, dur: 0.06, vol: 0.06 });
    applyTheme(button.dataset.theme as string);
    saveSettings(localStorage, settings);
  });
}
applyTheme(settings.theme);

/* Weapon chips stay one-tap selectors. Holding the missile chip temporarily
 * feeds the quick-missile input without changing the selected gun, replacing
 * the old duplicate right-rail missile button. */
for (const [id, weapon] of [
  ['wpn-pulse', 'pulse'],
  ['wpn-missile', 'missile'],
  ['wpn-laser', 'laser'],
] as Array<[string, PlayerWeapon]>) {
  touch.bindWeaponChip($(id)!, weapon);
}

/* ---------------- upgrade picks ---------------- */
const { showUpgrades, showCompanionUpgrades } = createUpgradePresenter(ctx, game, { autoTest: runtime.autotest });

window.addEventListener('resize', () => hangar.preview?.handleResize());

window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return; // typing a nickname or feedback
  if (e.code === 'KeyM') {
    ctx.audio.ensure();
    const muted = ctx.audio.toggleMute();
    if (game.state !== 'menu') ctx.hud.toast(muted ? '静音' : '声音开启', 0x88ccff);
  }
  // 跳过整个互动序章教学：桌面端指针被 game 捕获（指针锁定），Esc 已被浏览器
  // 预留用于退出指针锁定（游戏映射为暂停），故用独立的 P 键；skipPrologue 内部
  // 以 prologueActive 自护，非教学期间按 P 不触发任何行为。触屏端走页面按钮。
  if (e.code === 'KeyP') {
    if (game.state === 'playing' || game.state === 'story') story?.skipPrologue();
  }
  if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
    // 桌面端指针被 game 捕获（指针锁定），结算/间歇画面的按钮难以用鼠标点
    // 击，故补上键盘导航：Enter 触发该画面主按钮的同款逻辑。
    if (game.state === 'hub' && ctx.hud.current === 'hub') {
      // 等价于 btn-hub-continue：回到战斗循环，主循环接着弹出升级。
      game.state = 'playing';
    } else if (game.state === 'victory' && ctx.hud.current === 'victory') {
      // 等价于 vo-menu：回到机库。
      game.toMenu();
    } else if (game.state === 'gameover' && ctx.hud.current === 'gameover') {
      retryRun();
    } else if (game.state === 'menu' && ctx.hud.current === 'menu') {
      startGame();
    }
  }
});

/* ---------------- autotest hooks (headless smoke test) ---------------- */
const autotest = new AutotestController(ctx, game, {
  enabled: runtime.autotest,
  startWave: runtime.autoWave,
  globalObject: window,
});

/* ---------------- e2e test hook (gated behind ?e2e) ----------------
 * Lets Playwright force the upgrade screen and read live game state without
 * relying on pointer lock or an organic wave clear. Only exists when ?e2e is
 * in the URL, so it never affects normal play. forceUpgrade() triggers the
 * same UI path a real intermission would, letting the mobile regression test
 * tap a skill card exactly like a player would. */
if (runtime.e2e) {
  const existing = window.__NEON_VOID_TEST__ || {};
  let lockCalls = 0;
  const origLock: (...args: any[]) => any = ctx.input.lock.bind(ctx.input);
  ctx.input.lock = (...args: any[]) => { lockCalls++; return origLock(...args); };
  // 教学 e2e 的精确瞄准辅助：绕过 pointer lock 的合成鼠标精度限制，直接按
  // 相机空间误差写输入增量并保持开火，效果等同 autotest 的 autoPilot。
  const driveAim = new THREE.Vector3();
  function driveAimAndFire(): { tutorial: boolean; aliveEnemies: number; weapon: PlayerWeapon } {
    ctx.input.buttons.add(0);
    const enemy = ctx.enemies.nearestTo(ctx.player.pos, 2000);
    if (enemy) {
      driveAim.copy(enemy.pos).applyMatrix4(ctx.camera.matrixWorldInverse);
      const yawError = Math.atan2(driveAim.x, -driveAim.z);
      const pitchError = Math.atan2(driveAim.y, -driveAim.z);
      ctx.input.dx += Math.max(-1, Math.min(1, yawError)) * 55;
      ctx.input.dy += Math.max(-1, Math.min(1, -pitchError)) * 55;
    }
    return {
      tutorial: ctx.story?.prologueActive === true,
      aliveEnemies: ctx.enemies.aliveCount(),
      weapon: ctx.player.weapon,
    };
  }
  window.__NEON_VOID_TEST__ = {
    forceUpgrade: () => showUpgrades(),
    forceGameOver: () => game.gameOver(),
    driveAimAndFire,
    snapshot: () => ({
      ...((existing.snapshot ? existing.snapshot() : {}) as Record<string, unknown>),
      state: game.state,
      controlMode,
      locked: document.pointerLockElement === renderer.domElement,
      weapon: ctx.player.weapon,
      companionMode: settings.companionMode,
      shieldBoosted: ctx.player.shieldBoosted,
      quickMissileHeld: ctx.input.btn(2),
      aiSelectorOpen: touch.gameplayTimeScale < 1,
      aiPickerOpen: deskAI.gameplayTimeScale < 1,
      enemyWave: ctx.enemies.wave,
      visualChapter: ctx.env.visualChapter,
      upgradeVisible: !ctx.hud.el.upgrade.classList.contains('hidden'),
      prologueActive: ctx.story?.prologueActive === true,
      // Projected screen position (UV) of the black hole so visual e2e checks
      // know where to sample the accretion disk. Null outside a built scene.
      blackHole: (() => {
        const hole = ctx.env?.blackHole;
        if (!hole) return null;
        const p = new THREE.Vector3().copy(hole.position).project(camera);
        return { x: p.x * 0.5 + 0.5, y: -p.y * 0.5 + 0.5, visible: p.z < 1 };
      })(),
      lockCalls,
      renderPixelRatio: renderer.getPixelRatio(),
    }),
  };
}

/* ---------------- main loop ---------------- */
let lastT = performance.now();
let menuCamA = 0;
let upgradeToggle = false;
// Ambient (non-playing) screens advance their scene at a reduced cadence. The
// menu/pause/story overlays still need the 3D world alive behind them, but they
// don't need 60 fps, so we accumulate real time and render at most every
// AMBIENT_DT seconds, which frees the main thread for the UI cursor and input.
const AMBIENT_INTERVAL = 1 / 30;
let ambientAcc = 0;

/* Showcase orbit around the idle player ship on the start menu. */
function updateMenu(rdt: number) {
  menuCamA += rdt * 0.1;
  const yaw = 1.63 + Math.sin(menuCamA) * 0.26 * Math.min(1, camera.aspect);
  const p = ctx.player.pos;
  camera.position.set(
    p.x + Math.cos(yaw) * 14,
    p.y + 5.8 + Math.sin(menuCamA) * 1.1,
    p.z + Math.sin(yaw) * 14,
  );
  // The ship sits between the two menu panels.
  ctx.player.ship.visible = ctx.hud.current === 'menu';
  if (ctx.player.ship.visible) setShipPreview(ctx.player.model!, true);
  camera.lookAt(p.x, p.y, p.z);
  camera.fov = 60;
  camera.updateProjectionMatrix();
  ctx.player.ship.rotation.y = -2.2 + menuCamA * 2;
  for (const s of ctx.player.model!.userData.engines) {
    s.scale.z = 1.3 + Math.sin(ctx.time * 6) * 0.2;
  }
  ctx.fx.update(rdt, ctx.time);
  ctx.env.update(rdt, ctx.time);
}

/* Return to the mothership hub between chapters (before the final wave 30). */
function maybeShowHub(): boolean {
  if (!game.pendingUpgrade) return false;
  const w = ctx.enemies.wave;
  if (w % 5 === 0 && w < 30 && !game.hubShown) {
    game.hubShown = true;
    game.state = 'hub';
    ctx.hud.showScreen('hub');
    const idx = CHAPTERS.findIndex((c) => w >= c.startWave && w <= c.endWave);
    const cur = CHAPTERS[idx];
    const next = CHAPTERS[idx + 1];
    const clearedEl = document.getElementById('hub-cleared');
    const nextEl = document.getElementById('hub-next');
    if (clearedEl) clearedEl.textContent = cur ? `第${idx + 1}防区 · 代号「${cur.code}」已肃清` : '';
    if (nextEl) nextEl.textContent = next ? `下一防区代号「${next.code}」 · 母舰补给已就位` : '';
    return true;
  }
  return false;
}

/* Intermission upgrade pick between waves: companion upgrade alternates with
 * the base three-card pick, then the story layer adds a quip. */
function maybeShowUpgrade(): boolean {
  if (!game.pendingUpgrade || ctx.enemies.state !== 'intermission') return false;
  game.pendingUpgrade = false;
  const canCompanion = !!(ctx.companion && story?.enabled);
  if (canCompanion && upgradeToggle) {
    showCompanionUpgrades();
  } else {
    showUpgrades();
  }
  upgradeToggle = !upgradeToggle;
  if (story) story.quip();
  return true;
}

function updatePlaying(dt: number, rdt: number) {
  ctx.dt = dt;
  if (ctx.enemies.state === 'intermission') {
    if (maybeShowHub()) return;
    maybeShowUpgrade();
  }
  game.updateCombo(dt);
  if (story) story.tick(rdt);
  ctx.player.update(dt, ctx.time);
  ctx.enemies.update(dt, ctx.time);
  ctx.proj.update(dt);
  ctx.env.update(dt, ctx.time);
  ctx.fx.update(dt, ctx.time);
  ctx.player.updateCamera(rdt);
  if (ctx.companion) ctx.companion.update(dt, ctx.time);
  ctx.hud.update(rdt);
}

function updateDying(rdt: number) {
  const dt = rdt * 0.3; // slow-mo death
  game.dieT -= rdt;
  if (game.dieT <= 0) game.finishGameOver();
  ctx.dt = dt;
  game.updateCombo(dt);
  if (story) story.tick(rdt);
  ctx.player.update(dt, ctx.time);
  ctx.enemies.update(dt, ctx.time);
  ctx.proj.update(dt);
  ctx.env.update(dt, ctx.time);
  ctx.fx.update(dt, ctx.time);
  ctx.player.updateCamera(rdt);
  if (ctx.companion) ctx.companion.update(dt, ctx.time);
  ctx.hud.update(rdt);
}

/* Ambient world only: keeps the scene alive behind paused / static overlays. */
function updateAmbient(rdt: number) {
  ctx.fx.update(rdt * 0.5, ctx.time);
  if (game.state === 'gameover' || game.state === 'victory') {
    ctx.env.update(rdt * 0.2, ctx.time);
    ctx.player.updateCamera(rdt);
  }
}

renderer.setAnimationLoop(() => {
  const now = performance.now();
  const rawDt = (now - lastT) / 1000;
  const rdt = clamp(rawDt, 0, 0.05);
  lastT = now;
  ctx.time += rdt;

  autotest.tick(rdt);
  touch.update(rdt);
  deskAI.update(rdt);

  const state = game.state;
  const ambient =
    state === 'menu' || state === 'gameover' || state === 'victory' ||
    state === 'paused' || state === 'upgrade' || state === 'story' || state === 'hub';

  if (ambient) {
    // Throttle ambient scenes to ~30 fps. We pass the accumulated elapsed time
    // to the updater so animation speed stays time-correct even though it only
    // runs every other frame; rendering is skipped entirely on the in-between
    // frames to cut GPU work. Input and the end-of-frame key reset still run.
    ambientAcc += rawDt;
    if (ambientAcc >= AMBIENT_INTERVAL) {
      const dt = ambientAcc;
      ambientAcc = 0;
      if (state === 'menu') updateMenu(dt);
      else updateAmbient(dt);
      ctx.metrics.frame(rawDt, ctx);
      renderPipeline.render();
    }
  } else if (state === 'playing') {
    const dt = rdt * touch.gameplayTimeScale * deskAI.gameplayTimeScale;
    updatePlaying(dt, rdt);
    ctx.metrics.frame(rawDt, ctx);
    renderPipeline.render();
  } else if (state === 'dying') {
    updateDying(rdt);
    ctx.metrics.frame(rawDt, ctx);
    renderPipeline.render();
  }
  ctx.input.endFrame();
});

game.toMenu();
console.log('[neon-void] ready');

declare global {
  interface Window {
    __NEON_VOID_TEST__?: any;
  }
}
