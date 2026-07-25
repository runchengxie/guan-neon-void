import { BOSS_KINDS, PLAYER_VARIANTS } from './ships.js';
import { PROLOGUE, EPILOGUE } from './story-data.js';

// 视觉小说式剧情覆盖层：复用现有 .screen 机制，在战斗间隙弹对话。
// 全部由剧情开关控制（?story 或菜单按钮），默认不启用，不影响正常玩法与现有 e2e 测试。
// 不碰任何战斗数学，也不引入新构建依赖。
//
// 立绘为 2x2 表情精灵图：neutral / smile / serious / battle，
// 用 background-position 切到对应表情格，无 portrait 时回退到名字首字。
const MOOD_CELL = {
  neutral: '0% 0%',
  smile: '100% 0%',
  serious: '0% 100%',
  battle: '100% 100%',
};

export function setupStory(ctx, game, { enabled: initial = false } = {}) {
  const el = {
    root: document.getElementById('story'),
    portrait: document.getElementById('story-portrait'),
    name: document.getElementById('story-name'),
    text: document.getElementById('story-text'),
    cont: document.getElementById('story-continue'),
  };

  let enabled = initial;
  let queue = [];
  let onClose = null;
  let returnScreen = 'none';
  let returnState = 'playing';

  function render(beat) {
    el.name.textContent = beat.name || '';
    el.text.textContent = beat.text || '';
    if (beat.portrait) {
      const cell = MOOD_CELL[beat.mood] || MOOD_CELL.neutral;
      el.portrait.style.backgroundImage = `url("${beat.portrait}")`;
      el.portrait.style.backgroundSize = '200% 200%';
      el.portrait.style.backgroundPosition = cell;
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
    if (!enabled) {
      if (done) done();
      return;
    }
    const portrait = PROLOGUE.portrait;
    const beats = [
      { name: PROLOGUE.name, text: PROLOGUE.text, portrait, mood: PROLOGUE.mood || 'neutral' },
      ...PROLOGUE.beats.map((b) => ({
        name: b.name,
        text: b.text,
        portrait: b.portrait || portrait,
        mood: b.mood || 'neutral',
      })),
    ];
    open(beats, { onDone: done, screen: 'none', state: 'playing' });
  }

  // Boss 登场台词：战斗暂停，弹出该 Boss 的舰灵自白，确认后继续战斗。
  function playBossIntro(kind) {
    if (!enabled || game.state !== 'playing') return;
    const boss = BOSS_KINDS[kind] || BOSS_KINDS[0];
    open(
      [{ name: boss.persona, text: boss.intro, portrait: boss.portrait, mood: boss.mood || 'serious' }],
      { screen: 'none', state: 'playing' },
    );
  }

  // 终章：结算界面之上叠一段收尾，确认后回到结算界面。
  function playEpilogue() {
    if (!enabled) return;
    open(
      [{ name: EPILOGUE.name, text: EPILOGUE.text, portrait: EPILOGUE.portrait, mood: EPILOGUE.mood || 'neutral' }],
      { screen: 'gameover', state: 'gameover' },
    );
  }

  // 升级间歇冒一句舰长人设台词，强化角色感（带舰长立绘头像）。
  function quip() {
    if (!enabled) return;
    const variant = PLAYER_VARIANTS.find((v) => v.id === ctx.player.variantId);
    const persona = variant?.persona;
    const quips = persona?.quips;
    if (!quips || quips.length === 0) return;
    const line = quips[Math.floor(Math.random() * quips.length)];
    ctx.hud.toast(`${persona.captain}：${line}`, 0x00f6ff, persona.portrait);
  }

  // 钩子：EnemyManager 在 spawnBoss 末尾调用。
  game.onBossSpawn = (kind) => playBossIntro(kind);

  return {
    get enabled() {
      return enabled;
    },
    set enabled(value) {
      enabled = !!value;
    },
    playPrologue,
    playBossIntro,
    playEpilogue,
    quip,
  };
}
