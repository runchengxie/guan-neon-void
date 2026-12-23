import type { GameSession } from '../core/game-session.js';
import { t } from '../i18n.js';
import type { ControlMode } from '../input/control-mode.js';
import type { PlayerVariant } from '../models/ships.js';
import { BOSS_KINDS, PLAYER_VARIANTS } from '../models/ships.js';
import type { EnemyEntity, PlayerWeapon, PortraitMap } from '../types/entities.js';
import type { RuntimeContext } from '../types/runtime.js';
import { portraitPath } from '../ui/portrait-path.js';
import { CHAPTER_INTRO_BRIEF } from './chapters.js';
import { FlightMemory } from './flight-memory.js';
import {
  BOSS_TAUNTS,
  CHAPTER_COMMS,
  getCompanionVoicePack,
  getEnding,
  getEpilogue,
  getPrologue,
  NOVA_WELCOME_BACK,
  PROLOGUE,
  RETURN_COMMS,
} from './story-data.js';
import { hasVisitedLilyBay, rememberLilyBay } from './story-progress.js';

// 视觉小说式剧情覆盖层：复用现有 .screen 机制，在战斗间隙弹对话。
// 全部由剧情开关控制（?story 或菜单按钮），默认不启用，不影响正常玩法与现有 e2e 测试。
// 不碰任何战斗数学，也不引入新构建依赖。
//
// 立绘是独立 webp 文件，每个情绪一张（neutral/smile/serious/battle），
// 由 portrait 映射分发：{ neutral, smile, serious, battle }。
// 剧情按 beat.mood 取对应文件；没有对应图片时回退到名字首字。

const PROLOGUE_SEEN_KEY = 'neonvoid.prologueSeen';

type CompanionGroupKey = keyof PortraitMap | 'kill' | 'playerHit' | 'repair' | 'salvage';
type CompanionEventType = 'kill' | 'player-hit' | 'repair' | 'salvage';

// Preset changes have their own announcement and must not consume combat cooldown.
function isCombatEvent(type: string): type is CompanionEventType {
  return type === 'kill' || type === 'player-hit' || type === 'repair' || type === 'salvage';
}

// 解析某个情绪对应的立绘 URL：支持字符串（单图）或按情绪分发的映射。
function portraitUrl(portrait: string | PortraitMap | null, mood?: keyof PortraitMap): string | null {
  if (portrait && typeof portrait === 'object') {
    return (mood ? portrait[mood] : undefined) || portrait.neutral || Object.values(portrait)[0] || null;
  }
  return portrait || null;
}

// 按操控方式给出教学各步骤的操作提示。isTouch 决定提示文案指向触屏键还是键盘。
type TutorialHints = ReturnType<typeof tutorialHints>;

function tutorialHints(isTouch: boolean) {
  return {
    isTouch,
    fire: isTouch ? t('radio.tutorial.fire.touch') : t('radio.tutorial.fire.desktop'),
    switch: isTouch ? t('radio.tutorial.switch.touch') : t('radio.tutorial.switch.desktop'),
    dash: isTouch ? t('radio.tutorial.dash.touch') : t('radio.tutorial.dash.desktop'),
    flare: isTouch ? t('radio.tutorial.flare.touch') : t('radio.tutorial.flare.desktop'),
    nova: isTouch ? t('radio.tutorial.nova.touch') : t('radio.tutorial.nova.desktop'),
    strike: isTouch ? t('radio.tutorial.strike.touch') : t('radio.tutorial.strike.desktop'),
    companion: isTouch ? t('radio.tutorial.companion.touch') : t('radio.tutorial.companion.desktop'),
  };
}

interface StoryEl {
  root: HTMLElement | null;
  portrait: HTMLElement | null;
  name: HTMLElement | null;
  text: HTMLElement | null;
  cont: HTMLElement | null;
  skip: HTMLElement | null;
}

interface StoryBeat {
  name?: string;
  text?: string;
  portrait?: string | PortraitMap | null;
  mood?: keyof PortraitMap;
}

// 对话播放管线：管理队列、返回界面、自动推进与键盘操作。
// beats 是本次对话的若干句；screen/state 决定关闭后回到的界面与状态；
// autoAdvance 大于 0 时若干秒后自动推进（用于 Boss 登场等短狠话）。
function createStoryDialogue(
  ctx: RuntimeContext,
  game: GameSession,
  el: StoryEl,
): {
  open: (beats: StoryBeat[], opts?: { onDone?: () => void; screen?: string; state?: string; autoAdvance?: number }) => void;
  advance: () => void;
  skip: () => void;
} {
  let queue: StoryBeat[] = [];
  let onClose: (() => void) | null = null;
  let returnScreen = 'none';
  let returnState = 'playing';
  let autoT = 0;

  function open(beats: StoryBeat[], { onDone, screen, state, autoAdvance = 0 }: {
    onDone?: () => void;
    screen?: string;
    state?: string;
    autoAdvance?: number;
  } = {}): void {
    queue = beats.slice();
    onClose = onDone || null;
    returnScreen = screen || 'none';
    returnState = state || 'playing';
    game.state = 'story';
    ctx.hud.showScreen('story');
    attachStoryKeys();
    const first = queue.shift();
    if (first) render(el, first);
    clearTimeout(autoT);
    if (autoAdvance > 0) autoT = window.setTimeout(advance, autoAdvance * 1000);
  }

  function advance(): void {
    clearTimeout(autoT);
    if (queue.length > 0) {
      const next = queue.shift();
      if (next) render(el, next);
      return;
    }
    detachStoryKeys();
    ctx.hud.showScreen(returnScreen);
    game.state = returnState;
    const cb = onClose;
    onClose = null;
    if (cb) cb();
  }

  // 跳过当前整段对话（序章与首领登场都响应）。
  function skip(): void {
    clearTimeout(autoT);
    queue = [];
    advance();
  }

  el.cont?.addEventListener('click', advance);
  el.skip?.addEventListener('click', skip);
  el.root?.addEventListener('click', (e: MouseEvent) => {
    if (e.target === el.root) advance();
  });

  // 键盘 fallback：桌面端指针被 game 捕获（指针锁定）时鼠标点击不便，
  // 用 Enter / Space 推进「继续」、Esc 直接「跳过」。监听仅在对话开启期间挂载，
  // 关闭即移除，避免污染其它状态；并镜像升级界面：开启时解锁指针、关闭时重新锁定。
  function onStoryKey(e: KeyboardEvent): void {
    if (game.state !== 'story') return;
    if (e.code === 'Enter' || e.code === 'Space') {
      if (e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      advance();
    } else if (e.code === 'Escape') {
      e.preventDefault();
      skip();
    }
  }
  function attachStoryKeys(): void {
    if (typeof window === 'undefined') return;
    if (game.shouldLockPointer()) ctx.input.unlock();
    window.addEventListener('keydown', onStoryKey);
  }
  function detachStoryKeys(): void {
    if (typeof window === 'undefined') return;
    window.removeEventListener('keydown', onStoryKey);
    if (returnState === 'playing' && game.shouldLockPointer()) ctx.input.lock();
  }

  return { open, advance, skip };
}

// 互动序章教学：搭好空场（不起波次、不打横幅），用 hook 检测开火、切武器与
// 各技能，按步推进。返回教学进行中标记与 run / tick / skip 三个入口。
// 领航员教学 comm（不独占、不碰 game.state）。
function tutComm(ctx: RuntimeContext, name: string, portrait: PortraitMap, text: string, mood: keyof PortraitMap = 'serious'): void {
  emitComms(ctx, name, text, { colorHex: 0x00f6ff, portrait, mood });
}

// 生成一架教学敌机（标记 tutorial，不参与进攻名额）。
function spawnTutorialEnemy(ctx: RuntimeContext): EnemyEntity | null {
  const e = ctx.enemies.spawnEnemy('scout');
  if (e) e.tutorial = true;
  return e;
}

// 互动序章教学的可变状态与依赖。
interface TutorialState {
  prologueActive: boolean;
  step: number;
  fireHintRemaining: number;
  firedOnce: boolean;
  switchedOnce: boolean;
  done: (() => void) | null;
  toMenu: boolean;
  enemyA: EnemyEntity | null;
  enemyB: EnemyEntity | null;
}

// 挂接教学期间的事件钩子：检测开火、切武器与各技能，按步推进。
function attachTutorialHooks(
  ctx: RuntimeContext,
  game: GameSession,
  state: TutorialState,
  hints: TutorialHints,
  comm: (text: string, mood?: keyof PortraitMap) => void,
  finish: () => void,
): void {
  game.onPlayerFire = () => {
    // Touch auto-fire can start on the same frame as the aiming instructions.
    if (hints.isTouch || !state.prologueActive || state.step !== 1 || state.firedOnce) return;
    state.firedOnce = true;
    comm(t('radio.tutorial.firing'), 'battle');
  };
  game.onWeaponSwitch = (w: PlayerWeapon) => {
    if (!state.prologueActive || state.step !== 3 || state.switchedOnce) return;
    if (w === 'pulse') return; // 必须切到导弹 / 激光
    state.switchedOnce = true;
    const prompt = hints.isTouch && w === 'missile'
      ? t('radio.tutorial.missileHold')
      : t('radio.tutorial.switched');
    if (state.enemyB?.active) comm(prompt, 'battle');
    state.step = 4;
  };
  game.onPlayerSkill = (skill) => {
    if (!state.prologueActive) return;
    // Only the requested skill advances training. A pilot who tried the next
    // skill early must still be able to use it when its prompt appears.
    if (state.step === 6 && skill === 'dash') {
      ctx.player.flareCd = 0;
      state.step = 7;
      comm(hints.flare, 'serious');
    } else if (state.step === 7 && skill === 'flare') {
      ctx.player.novaCd = 0;
      state.step = 9;
      comm(hints.nova, 'serious');
    } else if (state.step === 9 && skill === 'nova') {
      ctx.player.addStrikeCharge(ctx.player.maxStrikeCharge);
      state.step = 11;
      comm(hints.strike, 'serious');
    } else if (state.step === 11 && skill === 'strike') {
      state.step = 14;
      comm(hints.companion, 'serious');
    }
  };
  game.onCompanionEvent = (event) => {
    if (!state.prologueActive || state.step !== 14 || event !== 'mode-switch') return;
    comm(t('radio.tutorial.complete'), 'smile');
    finish();
  };
}

// 教学状态机：每帧推进，靠 spawnEnemy 返回的实体 active 判定击杀。
function tickTutorial(
  ctx: RuntimeContext,
  state: TutorialState,
  hints: TutorialHints,
  comm: (text: string, mood?: keyof PortraitMap) => void,
  dt: number,
): void {
  switch (state.step) {
    case 0:
      comm(hints.fire, 'serious');
      state.fireHintRemaining = hints.isTouch ? 2.5 : 0;
      state.enemyA = spawnTutorialEnemy(ctx);
      state.step = 1;
      break;
    case 1:
      state.fireHintRemaining -= dt;
      if (state.fireHintRemaining <= 0 && state.enemyA && !state.enemyA.active) {
        comm(hints.switch, 'serious');
        state.enemyB = spawnTutorialEnemy(ctx);
        state.step = 3;
      }
      break;
    case 4:
      if (state.enemyB && !state.enemyB.active) {
        ctx.player.dashCd = 0;
        comm(hints.dash, 'serious');
        state.step = 6;
      }
      break;
    // 6/7/9/11/14 等技能/僚机操作，由 onPlayerSkill / onCompanionEvent 钩子推进。
    default:
      break;
  }
}

function createPrologueTutorial(
  ctx: RuntimeContext,
  game: GameSession,
  prologueName: string,
  prologuePortrait: PortraitMap,
  getHints: () => TutorialHints,
  restoreCompanionHook: (event: string) => void,
): {
  readonly prologueActive: boolean;
  readonly seen: boolean;
  run: (done?: () => void, toMenu?: boolean) => void;
  tick: (dt: number) => void;
  skip: () => void;
  cancel: () => void;
} {
  let seen = false;
  try { seen = game.storage?.getItem(PROLOGUE_SEEN_KEY) === '1'; } catch { /* current session only */ }
  const state: TutorialState = {
    prologueActive: false,
    step: 0,
    fireHintRemaining: 0,
    firedOnce: false,
    switchedOnce: false,
    done: null,
    toMenu: false,
    enemyA: null,
    enemyB: null,
  };

  let hints: TutorialHints;
  // 领航员教学 comm（不独占、不碰 game.state）。
  const comm = (text: string, mood: keyof PortraitMap = 'serious'): void =>
    tutComm(ctx, prologueName, prologuePortrait, text, mood);

  function showSkipBtn(): void {
    document.getElementById('btn-skip-prologue')?.classList.remove('hidden');
  }
  function hideSkipBtn(): void {
    document.getElementById('btn-skip-prologue')?.classList.add('hidden');
  }

  // 互动教学：搭好空场（不起波次、不打横幅），用 hook 检测开火、切武器与各技能，按步推进。
  function run(done?: () => void, toMenu = false): void {
    seen = true;
    try { game.storage?.setItem(PROLOGUE_SEEN_KEY, '1'); } catch { /* current session only */ }
    state.prologueActive = true;
    state.step = 0;
    state.firedOnce = false;
    state.switchedOnce = false;
    state.done = done ?? null;
    state.toMenu = toMenu;
    state.enemyA = null;
    state.enemyB = null;
    hints = getHints();
    game.start(1, { waves: false, banner: false });
    attachTutorialHooks(ctx, game, state, hints, comm, finish);
    showSkipBtn();
  }

  // A paused lesson can be abandoned without starting a wave or re-entering the menu.
  function cancel(): void {
    if (!state.prologueActive) return;
    state.prologueActive = false;
    game.onPlayerFire = () => {};
    game.onWeaponSwitch = () => {};
    game.onPlayerSkill = () => {};
    game.onCompanionEvent = restoreCompanionHook;
    ctx.enemies.reset();
    hideSkipBtn();
    state.done = null;
    state.toMenu = false;
  }

  function finish(): void {
    const { done, toMenu } = state;
    cancel();
    if (toMenu) game.toMenu();
    else done?.();
  }

  // 供「跳过教学」按钮调用：与正常结束同路径，只是不再播最后一句 comm。
  function skip(): void {
    if (state.prologueActive) finish();
  }

  return {
    get seen() { return seen; },
    get prologueActive() {
      return state.prologueActive;
    },
    run,
    tick: dt => tickTutorial(ctx, state, hints, comm, dt),
    skip,
    cancel,
  };
}

// 剧情片段工厂：序章、跳章摘要、通关结局、Boss 登场、终章收尾。
function createStoryScenes(
  ctx: RuntimeContext,
  game: GameSession,
  dialogue: ReturnType<typeof createStoryDialogue>,
  tutorial: ReturnType<typeof createPrologueTutorial>,
  enabled: () => boolean,
  returning: () => boolean,
  setBossKind: (kind: number) => void,
  resetCompanionTimer: () => void,
): {
  playPrologue: (fromStart?: boolean, done?: () => void, opts?: { toMenu?: boolean; force?: boolean }) => void;
  playChapterIntro: (startWave: number, done?: () => void) => void;
  playEnding: (onClear?: () => void) => void;
  playBossIntro: (kind: number) => void;
  playEpilogue: () => void;
} {
  // 序章：首次游玩（剧情模式、第 1 章、非自动化）进「互动教学」。老玩家 / 跳章 / 自动化 /
  // 重看菜单均不卡战斗，直接进游戏。
  function playPrologue(fromStart?: boolean, done?: () => void, opts?: { toMenu?: boolean; force?: boolean }): void {
    if (!enabled()) { if (done) done(); return; }
    // force 是显式按钮路径（重看序章/重玩教学），即便在 e2e/autotest 下也放行；
    // 自动开局路径仍被 e2e/autotest 跳过，避免序章挡住自动化冒烟流程。
    const interactive = !!fromStart
      && (!!opts?.force || (!tutorial.seen && !returning() && !ctx.runtime?.e2e && !ctx.runtime?.autotest));
    if (interactive) {
      tutorial.run(done, !!opts?.toMenu);
      return;
    }
    if (opts?.toMenu) game.toMenu();
    else if (done) done();
  }

  // 跳章前置摘要：从后期章节开局时，游戏进行中逐句飘出浓缩背景，不暂停战斗。
  function playChapterIntro(startWave: number, done?: () => void): void {
    if (done) done();
    if (!enabled() || startWave <= 1) return;
    CHAPTER_INTRO_BRIEF.forEach((line, i) => {
      window.setTimeout(() => {
        if (enabled() && game.state === 'playing') {
          emitComms(ctx, PROLOGUE.name, line, { colorHex: 0x00f6ff, portrait: PROLOGUE.portrait, mood: 'serious' });
        }
      }, 800 + i * 1400);
    });
  }

  // 通关结局：剧情模式击败终章 Boss 后触发。覆盖层播完直接走结算。
  function playEnding(onClear?: () => void): void {
    if (!enabled()) return;
    const ending = getEnding(ctx.settings?.companionMode);
    const portrait = ending.portrait;
    const beats: StoryBeat[] = [
      { name: ending.name, text: ending.text, portrait, mood: (ending.mood || 'neutral') as keyof PortraitMap },
      ...ending.beats.map((b) => ({
        name: b.name,
        text: b.text,
        portrait: b.portrait || portrait,
        mood: (b.mood || 'neutral') as keyof PortraitMap,
      })),
    ];
    dialogue.open(beats, {
      onDone: () => {
        onClear?.();
        game.finishVictory();
      },
      screen: 'victory',
      state: 'victory',
    });
  }

  // Boss 登场台词：战斗暂停，弹出该 Boss 的舰灵自白，几秒后或点击即继续。
  function playBossIntro(kind: number): void {
    if (!enabled() || game.state !== 'playing') return;
    setBossKind(kind); // 记录当前 BOSS 种类，供周期嘲讽使用
    const boss = BOSS_KINDS[kind] || BOSS_KINDS[0];
    const welcome = kind === 0 && ctx.enemies.wave === 5 && returning();
    const mood = welcome ? 'smile' : boss.mood || 'serious';
    resetCompanionTimer(); // 别在 BOSS 登场瞬间插僚机台词
    dialogue.open(
      [{ name: boss.persona, text: welcome ? NOVA_WELCOME_BACK : boss.intro, portrait: boss.portrait, mood: mood as keyof PortraitMap }],
      { screen: 'none', state: 'playing', autoAdvance: 3.5 },
    );
  }

  // 战败时先播放领航员的撤离通讯，再回到结算界面。
  function playEpilogue(): void {
    if (!enabled()) return;
    const epilogue = getEpilogue();
    dialogue.open(
      [{
        name: epilogue.name,
        text: epilogue.text,
        portrait: epilogue.portrait,
        mood: (epilogue.mood || 'neutral') as keyof PortraitMap,
      }],
      { screen: 'gameover', state: 'gameover' },
    );
  }

  return { playPrologue, playChapterIntro, playEnding, playBossIntro, playEpilogue };
}

function render(el: StoryEl, beat: StoryBeat): void {
  if (el.name) el.name.textContent = beat.name || '';
  if (el.text) el.text.textContent = beat.text || '';
  const portrait = portraitUrl(beat.portrait ?? null, beat.mood);
  if (el.portrait) {
    if (portrait) {
      // 单图立绘：按情绪取对应文件，直接铺满容器。
      el.portrait.style.backgroundImage = `url("${portraitPath(portrait)}")`;
      el.portrait.style.backgroundSize = 'cover';
      el.portrait.style.backgroundPosition = 'center';
      el.portrait.textContent = '';
      el.portrait.classList.add('has-img');
    } else {
      el.portrait.style.backgroundImage = '';
      el.portrait.style.backgroundSize = '';
      el.portrait.style.backgroundPosition = '';
      el.portrait.textContent = (beat.name || t('radio.unknown')).slice(0, 1);
      el.portrait.classList.remove('has-img');
    }
  }
}

/* ---------------- non-blocking comms (radio chatter) ---------------- */
// 这些在战斗中飘出，绝不暂停游戏，落在左侧 #comm 行后自动淡出。

interface CommEmitOptions {
  colorHex?: number;
  portrait?: string | PortraitMap | null;
  mood?: keyof PortraitMap;
}

function emitComms(
  ctx: RuntimeContext,
  name: string,
  text: string,
  { colorHex = 0x00f6ff, portrait = null, mood = undefined }: CommEmitOptions = {},
): void {
  ctx.hud.comm(name, text, { colorHex, portrait: portrait ?? undefined, mood });
}

function captainQuip(ctx: RuntimeContext): void {
  const variant = PLAYER_VARIANTS.find((v: PlayerVariant) => v.id === ctx.player.variantId);
  const persona = variant?.persona;
  const quips = persona?.quips;
  if (!quips || quips.length === 0) return;
  const line = quips[Math.floor(Math.random() * quips.length)];
  emitComms(ctx, t('radio.captain', { name: persona.captain }), line, { colorHex: 0x00f6ff, portrait: persona.portrait });
}

/**
 * 僚机无线电：按事件类型选台词组与立绘表情。
 * @param eventType 有事件则精准触发，无则走氛围轮询兜底
 */
function companionLine(ctx: RuntimeContext, eventType?: CompanionEventType): void {
  const voicePack = getCompanionVoicePack(ctx.settings?.companionMode || 'assault');
  const lines = voicePack.lines;
  if (!lines) return;
  // 事件钩子优先：游戏关键时刻直接锁定对应台词组与立绘表情。
  // kill→俏皮狠话 + battle 脸；player-hit→温柔安抚 + neutral 脸。
  // 这两组是台词分组 key（kill/playerHit），不是立绘 mood key。
  let groupKey: CompanionGroupKey;
  let mood: keyof PortraitMap;
  if (eventType === 'kill') {
    groupKey = 'kill';
    mood = 'battle';
  } else if (eventType === 'player-hit') {
    groupKey = 'playerHit';
    mood = 'neutral';
  } else if (eventType === 'repair') {
    groupKey = 'repair';
    mood = 'smile';
  } else if (eventType === 'salvage') {
    groupKey = 'salvage';
    mood = 'smile';
  } else {
    // 氛围闲聊兜底：按当前战场态势推断僚机表情——
    // 敌群密集→battle（俏皮狠话），否则轮换 serious / neutral / smile，让对话框随情境换脸。
    const enemies = ctx.enemies.list;
    const aliveCount = enemies.filter((e) => e.active && !e.isBoss).length;
    if (aliveCount >= 5) mood = 'battle';
    else {
      const pool: Array<keyof PortraitMap> = ['serious', 'neutral', 'smile'];
      mood = pool[Math.floor(Math.random() * pool.length)];
    }
    groupKey = mood;
  }
  const group = lines[groupKey] || lines.neutral;
  if (!group?.length) return;
  const line = group[Math.floor(Math.random() * group.length)];
  emitComms(ctx, voicePack.name, line, {
    colorHex: voicePack.color,
    portrait: voicePack.portrait,
    mood,
  });
}

function bossTaunt(ctx: RuntimeContext, kind: number): void {
  const lines = BOSS_TAUNTS[kind];
  if (!lines || lines.length === 0) return;
  const boss = BOSS_KINDS[kind] || BOSS_KINDS[0];
  const line = lines[Math.floor(Math.random() * lines.length)];
  emitComms(ctx, boss.persona, line, { colorHex: 0xff2040, portrait: boss.portrait, mood: 'battle' });
}

function chapterComm(ctx: RuntimeContext, wave: number, returning: boolean): void {
  const beat = (returning && RETURN_COMMS[wave]) || CHAPTER_COMMS[wave];
  if (!beat) return;
  if (beat.speaker === 'companion') {
    const mode = ctx.settings?.companionMode || 'assault';
    const voicePack = getCompanionVoicePack(mode);
    const text = beat.byMode?.[mode] ?? beat.text;
    emitComms(ctx, voicePack.name, text, {
      colorHex: voicePack.color,
      portrait: voicePack.portrait,
      mood: beat.mood,
    });
    return;
  }
  emitComms(ctx, PROLOGUE.name, beat.text, {
    colorHex: 0x00f6ff,
    portrait: PROLOGUE.portrait,
    mood: beat.mood,
  });
}

// 游戏事件钩子：击杀 / 受击等关键时刻即时触发僚机台词 + 换脸。
// 受 enabled / game.state 门控，与 setupStory 内部开关保持一致。
interface StoryOptions {
  enabled?: boolean;
  getControlMode?: () => ControlMode;
}

// setupStory 对外暴露的接口。
export interface StoryApi {
  beginFlight: () => void;
  finishFlight: () => void;
  enabled: boolean;
  prologueActive: boolean;
  playPrologue: (fromStart?: boolean, done?: () => void, opts?: { toMenu?: boolean; force?: boolean }) => void;
  skipPrologue: () => void;
  cancelPrologue: () => void;
  playChapterIntro: (startWave: number, done?: () => void) => void;
  playEnding: () => void;
  setFinalChapter: (v: boolean) => void;
  playBossIntro: (kind: number) => void;
  playEpilogue: () => void;
  quip: () => void;
  tick: (dt: number) => void;
}

function createFlightRadio(ctx: RuntimeContext, game: GameSession, returning: () => boolean) {
  // in-game comms timers (only advance while actually playing)
  let companionTimer = 16 + Math.random() * 10; // first companion line ~16-26s in
  let bossTimer = 12;
  let eventCdT = 0; // 事件钩子（击杀/受击）冷却，避免连杀时刷屏
  let bossKind = -1;
  let lastChapterWave = 0;
  const memory = new FlightMemory();

  function beginFlight(): void {
    lastChapterWave = 0;
    bossKind = -1;
    eventCdT = 0;
    bossTimer = 12;
    companionTimer = 16;
    if (!game.autoTest && !game.practice) memory.begin(game.storage);
  }

  function recall(dt: number, bossActive: boolean): boolean {
    const cue = memory.take(dt, eventCdT > 0 || (bossActive && bossTimer < 4));
    if (!cue) return false;
    const mode = ctx.settings.companionMode;
    const pack = getCompanionVoicePack(mode);
    emitComms(ctx, pack.name, t(`radio.recall.${cue}.${mode}`), {
      colorHex: pack.color, portrait: pack.portrait, mood: cue === 'streak' ? 'smile' : 'serious',
    });
    eventCdT = 6;
    companionTimer = 16;
    return true;
  }

  // 游戏事件钩子：击杀 / 受击等关键时刻即时触发僚机台词 + 换脸。
  // 作为内部闭包，可直接访问本作用域的 eventCdT 冷却计时。
  function dispatchCompanionEvent(type: string): void {
    if (type === 'kill' && !game.autoTest && !game.practice) {
      memory.kill(game.combo, ctx.player.hp / ctx.player.maxHp);
    }
    if (eventCdT > 0 || !isCombatEvent(type)) return;
    if (!game.autoTest && !game.practice && recall(0, false)) return;
    companionLine(ctx, type);
    eventCdT = 6; // 事件台词 6 秒内不再因击杀/受击触发
  }

  // 每帧推进：仅在剧情开启且正在战斗时，按节奏喷出僚机/BOSS 通讯。
  function tick(dt: number): void {
    if (eventCdT > 0) eventCdT -= dt;
    const wave = ctx.enemies.wave;
    if (wave !== lastChapterWave) {
      lastChapterWave = wave;
      memory.enter(wave);
      if (!ctx.enemies.list.some((e) => e.active && e.isBoss)) {
        chapterComm(ctx, wave, returning());
        companionTimer = 12;
      }
    }
    const boss = ctx.enemies.list.find((e) => e.active && e.isBoss);
    if (!game.autoTest && !game.practice && recall(dt, !!boss)) return;
    if (boss) {
      bossTimer -= dt;
      if (bossTimer <= 0) {
        // Boss 战里以 Boss 嘲讽为主，僚机专属台词按概率穿插，
        // 且两者共用一个计时器，避免同一时刻两条通讯挤在一起。
        const voicePack = getCompanionVoicePack(
          ctx.settings?.companionMode || 'assault',
        );
        const wingLines = voicePack.bossLines[bossKind >= 0 ? bossKind : 0];
        if (wingLines && wingLines.length > 0 && Math.random() < 0.4) {
          const line = wingLines[Math.floor(Math.random() * wingLines.length)];
          emitComms(ctx, voicePack.name, line, {
            colorHex: voicePack.color,
            portrait: voicePack.portrait,
            mood: 'battle',
          });
        } else {
          bossTaunt(ctx, bossKind >= 0 ? bossKind : 0);
        }
        bossTimer = 12 + Math.random() * 6;
      }
      return; // BOSS 战里不插普通僚机闲聊
    }
    companionTimer -= dt;
    if (companionTimer <= 0) {
      companionLine(ctx);
      companionTimer = 32 + Math.random() * 16;
    }
  }

  return {
    tick, beginFlight, dispatchCompanionEvent,
    finishFlight: () => memory.finish(game.storage, game.deathWave || ctx.enemies.wave),
    setBoss: (kind: number) => { bossKind = kind; },
    delay: () => { companionTimer = 14; },
  };
}

export function setupStory(
  ctx: RuntimeContext,
  game: GameSession,
  { enabled: initial = false, getControlMode }: StoryOptions = {},
): StoryApi {
  const el: StoryEl = {
    root: document.getElementById('story'),
    portrait: document.getElementById('story-portrait'),
    name: document.getElementById('story-name'),
    text: document.getElementById('story-text'),
    cont: document.getElementById('story-continue'),
    skip: document.getElementById('story-skip'),
  };

  let enabled = initial;
  let returning = hasVisitedLilyBay(game.storage);
  let finalChapter = false; // 剧情模式开局时为 true，击败终章 Boss 触发 ending
  const prologue = getPrologue(); // 领航员名/立绘，互动序章的 comm 署名用

  const radio = createFlightRadio(ctx, game, () => returning);

  // 互动序章教学状态机
  const hints = () => tutorialHints(getControlMode?.() === 'touch');
  const tutorial = createPrologueTutorial(
    ctx, game, prologue.name, prologue.portrait, hints,
    (type) => dispatchCompanionEvent(type),
  );

  const dialogue = createStoryDialogue(ctx, game, el);

  // 剧情片段：序章教学、跳章摘要、通关结局、Boss 登场、终章收尾。
  const scenes = createStoryScenes(
    ctx, game, dialogue, tutorial,
    () => enabled, () => returning,
    radio.setBoss, radio.delay,
  );

  function dispatchCompanionEvent(type: string): void {
    if (enabled && game.state === 'playing' && !game.practice) radio.dispatchCompanionEvent(type);
  }

  function tick(dt: number): void {
    if (!enabled || game.state !== 'playing' || game.practice) return;
    if (tutorial.prologueActive) tutorial.tick(dt);
    else radio.tick(dt);
  }

  // 钩子：EnemyManager 在 spawnBoss 末尾调用。
  game.onBossSpawn = (kind) => scenes.playBossIntro(kind);

  // 终章 Boss 被击败：剧情模式走 ending 收尾，挑战模式直接通关结算。
  game.onBossDefeated = (kind) => {
    if (kind !== BOSS_KINDS.length - 1) return;
    if (finalChapter && enabled && game.state === 'playing') {
      scenes.playEnding(() => {
        if (game.autoTest || ctx.runtime?.e2e || returning) return;
        returning = true;
        rememberLilyBay(game.storage);
      });
    } else if (!enabled && game.state === 'playing') {
      game.win();
    }
  };

  // 钩子：enemies.ts / player.ts 在击杀、受击关键时刻调用。
  // 事件触发时即时播出台词 + 换脸，仍受 enabled/state 门控。
  game.onCompanionEvent = (type) => dispatchCompanionEvent(type);

  return {
    beginFlight() {
      if (enabled && !game.practice) radio.beginFlight();
    },
    finishFlight() {
      if (enabled && !game.autoTest && !game.practice && !tutorial.prologueActive) radio.finishFlight();
    },
    get enabled() {
      return enabled;
    },
    set enabled(value: boolean) {
      enabled = !!value;
    },
    get prologueActive() {
      return tutorial.prologueActive;
    },
    playPrologue: scenes.playPrologue,
    skipPrologue: tutorial.skip,
    cancelPrologue: tutorial.cancel,
    playChapterIntro: scenes.playChapterIntro,
    playEnding: () => scenes.playEnding(),
    setFinalChapter(v: boolean) {
      finalChapter = !!v;
    },
    playBossIntro: scenes.playBossIntro,
    playEpilogue: scenes.playEpilogue,
    quip: () => captainQuip(ctx),
    tick,
  };
}
