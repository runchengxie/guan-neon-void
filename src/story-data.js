// 剧情覆盖层的文本数据，全部走 ?story 开关，默认不加载。
// 先放序章与终章样例，章节以 Boss 为单位在 ships.js 的 BOSS_KINDS 里扩展。

export const PROLOGUE = {
  name: '领航员 · 星',
  portrait: '/story/navigator.webp',
  mood: 'neutral',
  text: '欢迎回到舰桥，舰长。虚空边缘的母巢正在苏醒，各色舰灵也嗅到了战意。',
  beats: [
    { name: '领航员 · 星', mood: 'smile', text: '你的机体里都住着一位舰灵。' },
    { name: '领航员 · 星', mood: 'serious', text: '撑过一轮轮波次，把它们一一唤醒，谜底就藏在尽头。' },
  ],
};

export const EPILOGUE = {
  name: '领航员 · 星',
  portrait: '/story/navigator.webp',
  mood: 'neutral',
  text: '母巢退去，但虚空从不安静。这一程，你和数据里的舰灵并肩走到了最后。',
};
