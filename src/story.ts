import { CHAPTER_INTRO_BRIEF } from './chapters.js';
import {
  companionIdentityFromRuntime,
  presentCompanionText,
} from './companion-identity.js';
import type { ControlMode } from './control-mode.js';
import type { GameSession } from './game-session.js';
import type { PlayerVariant } from './ships.js';
import { BOSS_KINDS, PLAYER_VARIANTS } from './ships.js';
import {
  BOSS_TAUNTS,
  CHAPTER_COMMS,
  getCompanionVoicePack,
  getEnding,
  getEpilogue,
  getPrologue,
  getTutorialBeats,
  PROLOGUE,
} from './story-data.js';
import type { PortraitMap } from './types/entities.js';
import type { RuntimeContext } from './types/runtime.js';

// 视觉小说式剧情覆盖层：复用现有 .screen 机制，在战斗间隙弹对话。
// 全部由剧情开关控制（?story 或菜单按钮），默认不启用，不影响正常玩法与现有 e2e 测试。
// 不碰任何战斗数学，也不引入新构建依赖。
//
// 立绘是独立 webp 文件，每个情绪一张（neutral/smile/serious/battle），
// 由 portrait 映射分发：{ neutral, smile, serious, battle }。
// 剧情按 beat.mood 取对应文件；没有对应图片时回退到名字首字。

const PROLOGUE_SEEN_KEY = 'neonvoid.prologueSeen';

// ASSAULT.lines 的键集合：PortraitMap 的四种情绪 + kill/playerHit 两组事件台词。
type CompanionGroupKey = keyof PortraitMap | 'kill' | 'playerHit' | 'modeSwitch' | 'repair' | 'salvage';
type CompanionEventType = 'kill' | 'player-hit' | 'mode-switch' | 'repair' | 'salvage';

// 解析某个情绪对应的立绘 URL：支持字符串（单图）或按情绪分发的映射。
function portraitUrl(portrait: string | PortraitMap | null, mood?: keyof PortraitMap): string | null {
  if (portrait && typeof portrait === 'object') {
    return (mood ? portrait[mood] : undefined) || portrait.neutral || Object.values(portrait)[0] || null;
  }
  return portrait || null;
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

function render(el: StoryEl, beat: StoryBeat): void {
  if (el.name) el.name.textContent = beat.name || '';
  if (el.text) el.text.textContent = beat.text || '';
  const portrait = portraitUrl(beat.portrait ?? null, beat.mood);
  if (el.portrait) {
    if (portrait) {
      // 单图立绘：按情绪取对应文件，直接铺满容器。
      el.portrait.style.backgroundImage = `url("${portrait}")`;
      el.portrait.style.backgroundSize = 'cover';
      el.portrait.style.backgroundPosition = 'center';
      el.portrait.textContent = '';
      el.portrait.classList.add('has-img');
    } else {
      el.portrait.style.backgroundImage = '';
      el.portrait.style.backgroundSize = '';
      el.portrait.style.backgroundPosition = '';
      el.portrait.textContent = (beat.name || '？').slice(0, 1);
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
  emitComms(ctx, `${persona.captain} · 舰长`, line, { colorHex: 0x00f6ff, portrait: persona.portrait });
}

/**
 * 僚机无线电：按事件类型选台词组与立绘表情。
 * @param eventType 有事件则精准触发，无则走氛围轮询兜底
 */
function companionLine(ctx: RuntimeContext, eventType?: CompanionEventType): void {
  const identity = companionIdentityFromRuntime(ctx.runtime);
  const voicePack = getCompanionVoicePack(ctx.settings?.companionMode || 'assault', identity);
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
  } else if (eventType === 'mode-switch') {
    groupKey = 'modeSwitch';
    mood = 'smile';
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
  emitComms(ctx, boss.persona, line, { colorHex: 0xff2040, portrait: boss.portrait });
}

function chapterComm(ctx: RuntimeContext, wave: number): void {
  const beat = CHAPTER_COMMS[wave];
  if (!beat) return;
  if (beat.speaker === 'companion') {
    const mode = ctx.settings?.companionMode || 'assault';
    const identity = companionIdentityFromRuntime(ctx.runtime);
    const voicePack = getCompanionVoicePack(mode, identity);
    const text = presentCompanionText(beat.byMode?.[mode] ?? beat.text, identity);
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

// oxlint-disable-next-line max-lines-per-function -- 剧情装配函数，计划拆分为序章/首领登场/间歇的子流程
export function setupStory(
  ctx: RuntimeContext,
  game: GameSession,
  { enabled: initial = false, getControlMode }: StoryOptions = {},
): {
  enabled: boolean;
  playPrologue: (fromStart?: boolean, done?: () => void, opts?: { toMenu?: boolean }) => void;
  playChapterIntro: (startWave: number, done?: () => void) => void;
  playEnding: () => void;
  setFinalChapter: (v: boolean) => void;
  playBossIntro: (kind: number) => void;
  playEpilogue: () => void;
  quip: () => void;
  tick: (dt: number) => void;
} {
  const el: StoryEl = {
    root: document.getElementById('story'),
    portrait: document.getElementById('story-portrait'),
    name: document.getElementById('story-name'),
    text: document.getElementById('story-text'),
    cont: document.getElementById('story-continue'),
    skip: document.getElementById('story-skip'),
  };

  let enabled = initial;
  let queue: StoryBeat[] = [];
  let onClose: (() => void) | null = null;
  let returnScreen = 'none';
  let returnState = 'playing';
  let autoT = 0;
  let prologueSeen = false;
  let finalChapter = false; // 终章（第六章）开局时为 true，击败终章 Boss 触发 ending
  const identity = companionIdentityFromRuntime(ctx.runtime);
  const prologueSeenKey = identity === 'presets' ? `${PROLOGUE_SEEN_KEY}.presets` : PROLOGUE_SEEN_KEY;
  try { prologueSeen = localStorage.getItem(prologueSeenKey) === '1'; } catch { /* no storage */ }

  // in-game comms timers (only advance while actually playing)
  let companionTimer = 16 + Math.random() * 10; // first companion line ~16-26s in
  let bossTimer = 12;
  let eventCdT = 0; // 事件钩子（击杀/受击）冷却，避免连杀时刷屏
  let bossKind = -1;
  let lastChapterWave = 0;

  // beats：本轮对话的若干句；returnScreen/returnState：关闭后回到的界面与状态。
  // autoAdvance：>0 时若干秒后自动推进/关闭（用于 BOSS 登场等短狠话）。
  interface OpenOptions {
    onDone?: () => void;
    screen?: string;
    state?: string;
    autoAdvance?: number;
  }
  function open(beats: StoryBeat[], { onDone, screen, state, autoAdvance = 0 }: OpenOptions = {}): void {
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

  // skip the current dialogue entirely (prologue and boss intros both honour it)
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
    if (game.shouldLockPointer()) ctx.input.lock();
  }

  // 序章：默认仅首次启动播放，看完或跳过都记到 localStorage，之后直接进战斗。
  // fromStart 为真时（从第一章开局）忽略已看标记，每次都重播；跳章（startWave>1）
  // 由调用方不传 fromStart 来跳过，避免打断后期章节的紧凑开局。
  function playPrologue(fromStart?: boolean, done?: () => void, opts?: { toMenu?: boolean }): void {
    if (!enabled) { if (done) done(); return; }
    if (prologueSeen && !fromStart) { if (done) done(); return; }
    try { localStorage.setItem(prologueSeenKey, '1'); } catch { /* no storage */ }
    const prologue = getPrologue(identity);
    const portrait = prologue.portrait;
    const cm = getControlMode?.() ?? 'desktop';
    // getTutorialBeats 返回 story-data 的 StoryBeat（mood 为 string），与此处本地
    // StoryBeat（mood 为 keyof PortraitMap）名义不同但结构兼容，运行期一致，故转译。
    const ops = getTutorialBeats(cm, identity) as unknown as StoryBeat[];
    const beats: StoryBeat[] = [
      { name: prologue.name, text: prologue.text, portrait, mood: (prologue.mood || 'neutral') as keyof PortraitMap },
      ...prologue.beats.map((b) => ({
        name: b.name,
        text: b.text,
        portrait: b.portrait || portrait,
        mood: (b.mood || 'neutral') as keyof PortraitMap,
      })),
      ...ops,
    ];
    open(beats, { onDone: done, screen: opts?.toMenu ? 'menu' : 'none', state: opts?.toMenu ? 'menu' : 'playing' });
  }

  // 跳章前置摘要：从后期章节开局时，游戏进行中逐句飘出浓缩背景，不暂停战斗。
  function playChapterIntro(startWave: number, done?: () => void): void {
    if (done) done();
    if (!enabled || startWave <= 1) return;
    CHAPTER_INTRO_BRIEF.forEach((line, i) => {
      window.setTimeout(() => {
        if (enabled && game.state === 'playing') {
          emitComms(ctx, PROLOGUE.name, line, { colorHex: 0x00f6ff, portrait: PROLOGUE.portrait, mood: 'serious' });
        }
      }, 800 + i * 1400);
    });
  }

  // 通关结局：从终章开局且击败终章 Boss 后触发。覆盖层播完直接走结算，
  // 复用现有排行榜上传流程，让通关成绩也能上榜。
  function playEnding(): void {
    if (!enabled) return;
    const ending = getEnding(identity);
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
    open(beats, { onDone: () => game.finishVictory(), screen: 'victory', state: 'victory' });
  }

  // Boss 登场台词：战斗暂停，弹出该 Boss 的舰灵自白，几秒后或点击即继续。
  function playBossIntro(kind: number): void {
    if (!enabled || game.state !== 'playing') return;
    bossKind = kind; // 记录当前 BOSS 种类，供周期嘲讽使用
    const boss = BOSS_KINDS[kind] || BOSS_KINDS[0];
    companionTimer = 14; // 别在 BOSS 登场瞬间插僚机台词
    open(
      [{ name: boss.persona, text: boss.intro, portrait: boss.portrait, mood: (boss.mood || 'serious') as keyof PortraitMap }],
      { screen: 'none', state: 'playing', autoAdvance: 3.5 },
    );
  }

  // 终章：结算界面之上叠一段收尾，确认后回到结算界面。
  function playEpilogue(): void {
    if (!enabled) return;
    const epilogue = getEpilogue(identity);
    open(
      [{
        name: epilogue.name,
        text: epilogue.text,
        portrait: epilogue.portrait,
        mood: (epilogue.mood || 'neutral') as keyof PortraitMap,
      }],
      { screen: 'gameover', state: 'gameover' },
    );
  }

  // 游戏事件钩子：击杀 / 受击等关键时刻即时触发僚机台词 + 换脸。
  // 作为内部闭包，可直接访问本作用域的 eventCdT 冷却计时。
  function dispatchCompanionEvent(type: string): void {
    if (!enabled || game.state !== 'playing') return;
    if (eventCdT > 0) return; // 冷却中，跳过本次事件触发
    companionLine(ctx, type as CompanionEventType | undefined);
    eventCdT = 6; // 事件台词 6 秒内不再因击杀/受击触发
  }

  // 每帧推进：仅在剧情开启且正在战斗时，按节奏喷出僚机/BOSS 通讯。
  function tick(dt: number): void {
    if (!enabled || game.state !== 'playing') return;
    if (eventCdT > 0) eventCdT -= dt;
    const wave = ctx.enemies.wave;
    if (wave !== lastChapterWave) {
      lastChapterWave = wave;
      if (!ctx.enemies.list.some((e) => e.active && e.isBoss)) {
        chapterComm(ctx, wave);
        companionTimer = 12;
      }
    }
    const boss = ctx.enemies.list.find((e) => e.active && e.isBoss);
    if (boss) {
      bossTimer -= dt;
      if (bossTimer <= 0) {
        // Boss 战里以 Boss 嘲讽为主，僚机专属台词按概率穿插，
        // 且两者共用一个计时器，避免同一时刻两条通讯挤在一起。
        const voicePack = getCompanionVoicePack(
          ctx.settings?.companionMode || 'assault',
          identity,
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

  // 钩子：EnemyManager 在 spawnBoss 末尾调用。
  game.onBossSpawn = (kind) => playBossIntro(kind);

  // 终章 Boss 被击败：剧情模式走 ending 收尾，挑战模式直接通关结算。
  game.onBossDefeated = (kind) => {
    if (kind !== BOSS_KINDS.length - 1) return;
    if (finalChapter && enabled && game.state === 'playing') {
      playEnding();
    } else if (!enabled && game.state === 'playing') {
      game.win();
    }
  };

  // 钩子：enemies.ts / player.ts 在击杀、受击关键时刻调用。
  // 事件触发时即时播出台词 + 换脸，仍受 enabled/state 门控。
  game.onCompanionEvent = (type) => dispatchCompanionEvent(type);

  return {
    get enabled() {
      return enabled;
    },
    set enabled(value: boolean) {
      enabled = !!value;
    },
    playPrologue,
    playChapterIntro,
    playEnding,
    setFinalChapter(v: boolean) {
      finalChapter = !!v;
    },
    playBossIntro,
    playEpilogue,
    quip: () => captainQuip(ctx),
    tick,
  };
}
