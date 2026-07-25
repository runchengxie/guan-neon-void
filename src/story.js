import { BOSS_KINDS, PLAYER_VARIANTS } from './ships.js';
import { PROLOGUE, EPILOGUE } from './story-data.js';

// 视觉小说式剧情覆盖层：复用现有 .screen 机制，在战斗间隙弹对话。
// 全部由 ?story 开关，默认不启用，不影响正常玩法与现有 e2e 测试。
// 不碰任何战斗数学，也不引入新构建依赖。
export function setupStory(ctx, game, { enabled }) {
  if (!enabled) return null;

  const el = {
    root: document.getElementById('story'),
    portrait: document.getElementById('story-portrait'),
    name: document.getElementById('story-name'),
    text: document.getElementById('story-text'),
    cont: document.getElementById('story-continue'),
  };

  let queue = [];
  let onClose = null;
  let returnScreen = 'none';
  let returnState = 'playing';

  function render(beat) {
    el.name.textContent = beat.name;
    el.text.textContent = beat.text;
    el.portrait.textContent = (beat.name || '？').slice(0, 1);
  }

  // beats：本轮对话的若干句；returnScreen/returnState：关闭后回到的界面与状态。
  function open(beats, { onDone, screen, state } = {}) {
    queue = beats.slice();
    onClose = onDone || null;
    returnScreen = screen || 'none';
    returnState = state || 'playing';
    game.state = 'story';
    ctx.hud.showScreen('story');
    render(queue.shift());
  }

  function advance() {
    if (queue.length > 0) {
      render(queue.shift());
      return;
    }
    ctx.hud.showScreen(returnScreen);
    game.state = returnState;
    const cb = onClose;
    onClose = null;
    if (cb) cb();
  }

  el.cont.addEventListener('click', advance);
  el.root.addEventListener('click', (e) => {
    if (e.target === el.root) advance();
  });

  // 序章：从菜单进入时先讲背景，确认后再正式开局。
  function playPrologue(done) {
    const beats = [{ name: PROLOGUE.name, text: PROLOGUE.text }, ...PROLOGUE.beats];
    open(beats, { onDone: done, screen: 'none', state: 'playing' });
  }

  // Boss 登场台词：战斗暂停，弹出该 Boss 的舰灵自白，确认后继续战斗。
  function playBossIntro(kind) {
    if (game.state !== 'playing') return;
    const boss = BOSS_KINDS[kind] || BOSS_KINDS[0];
    open([{ name: boss.persona, text: boss.intro }], {
      screen: 'none',
      state: 'playing',
    });
  }

  // 终章：结算界面之上叠一段收尾，确认后回到结算界面。
  function playEpilogue() {
    open([{ name: EPILOGUE.name, text: EPILOGUE.text }], {
      screen: 'gameover',
      state: 'gameover',
    });
  }

  // 升级间歇冒一句舰长人设台词，强化角色感。
  function quip() {
    const variant = PLAYER_VARIANTS.find((v) => v.id === ctx.player.variantId);
    const quips = variant?.persona?.quips;
    if (!quips || quips.length === 0) return;
    const line = quips[Math.floor(Math.random() * quips.length)];
    ctx.hud.toast(`${variant.persona.captain}：${line}`, 0x00f6ff);
  }

  // 钩子：EnemyManager 在 spawnBoss 末尾调用。
  game.onBossSpawn = (kind) => playBossIntro(kind);

  return { playPrologue, playBossIntro, playEpilogue, quip };
}
