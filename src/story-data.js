// 剧情覆盖层的文本数据，全部走 ?story 开关，默认不加载。
// 先放序章与终章样例，章节以 Boss 为单位在 ships.js 的 BOSS_KINDS 里扩展。

export const PROLOGUE = {
  name: '领航员 · 星',
  portrait: {
    neutral: '/story/navigator-neutral.webp',
    smile: '/story/navigator-smile.webp',
    serious: '/story/navigator-serious.webp',
    battle: '/story/navigator-battle.webp',
  },
  mood: 'neutral',
  text: '欢迎回到舰桥，舰长。虚空边缘的母巢正在苏醒，各色舰灵也嗅到了战意。',
  beats: [
    { name: '领航员 · 星', mood: 'smile', text: '你的机体里都住着一位舰灵。' },
    { name: '领航员 · 星', mood: 'serious', text: '撑过一轮轮波次，把它们一一唤醒，谜底就藏在尽头。' },
  ],
};

export const EPILOGUE = {
  name: '领航员 · 星',
  portrait: {
    neutral: '/story/navigator-neutral.webp',
    smile: '/story/navigator-smile.webp',
    serious: '/story/navigator-serious.webp',
    battle: '/story/navigator-battle.webp',
  },
  mood: 'neutral',
  text: '母巢退去，但虚空从不安静。这一程，你和数据里的舰灵并肩走到了最后。',
};

// 僚机无线电：战斗中不定期飘出，绝不停下游戏（对应 #comm 行）。
export const WINGMAN = {
  name: '僚机 · 赤羽',
  // 立绘：AI 僚机的机甲头像，无线电框（#comm-avatar）按 .neutral 解析。
  portrait: { neutral: '/story/wingman-neutral.svg' },
  lines: [
    '左翼已清空，舰长，保持节奏。',
    '能量回充正常，放心过载推进。',
    '锁定了一台精英，要不要我牵制？',
    '母巢的气息更近了，别掉以轻心。',
    '漂亮的一击！再来一波。',
    '护盾见底之前，我先顶上去。',
  ],
};

// BOSS 战中的嘲讽台词，按 BOSS_KINDS 的 kind 索引抽取，叠在登场狠话之外周期播放。
export const BOSS_TAUNTS = {
  0: [
    '钢铁不灭，你的火光只是点缀。',
    '靠近我的环阵，你就成了零件。',
  ],
  1: [
    '想绕后？我的爪子覆盖了每个角度。',
    '挣扎吧，这让回收更有趣。',
  ],
  2: [
    '多飞一会儿，茧才织得紧。',
    '你每躲一次，我多一根丝。',
  ],
};
