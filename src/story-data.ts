// 剧情覆盖层的文本数据，全部走 ?story 开关，默认不加载。
// 先放序章与终章样例，章节以 Boss 为单位在 ships.js 的 BOSS_KINDS 里扩展。

import type { PortraitMap } from './types/entities.js';

type WingmanMood = 'serious' | 'neutral' | 'smile' | 'battle' | 'kill' | 'playerHit';

interface StoryBeat {
  name: string;
  mood: string;
  text: string;
  // 单 beat 可覆盖序章级立绘；缺省时回落到序章 portrait。
  portrait?: PortraitMap;
}

interface PrologueData {
  name: string;
  portrait: PortraitMap;
  mood: string;
  text: string;
  beats: StoryBeat[];
}

interface EpilogueData {
  name: string;
  portrait: PortraitMap;
  mood: string;
  text: string;
}

interface WingmanData {
  name: string;
  portrait: PortraitMap;
  lines: Record<WingmanMood, string[]>;
}

export interface ChapterComm {
  speaker: 'navigator' | 'wingman';
  mood: keyof PortraitMap;
  text: string;
}

export const PROLOGUE: PrologueData = {
  name: '领航员 · 星',
  portrait: {
    neutral: '/story/navigator-neutral.webp',
    smile: '/story/navigator-smile.webp',
    serious: '/story/navigator-serious.webp',
    battle: '/story/navigator-battle.webp',
  },
  mood: 'neutral',
  text: '欢迎回到舰桥，舰长。边境航标一夜之间全熄灭了，最后一段影像里，只剩三位陌生舰长的笑脸。',
  beats: [
    { name: '僚机 · 赤羽', mood: 'smile', text: '所以我偷偷先飞出来啦。别担心，我会跟紧您的。', portrait: {
      neutral: '/story/wingman-neutral.webp',
      smile: '/story/wingman-smile.webp',
      serious: '/story/wingman-serious.webp',
      battle: '/story/wingman-battle.webp',
    } },
    { name: '领航员 · 星', mood: 'serious', text: '循着信号穿过三道封锁，找到黑洞背后的母巢。别让赤羽独自冲得太远。' },
  ],
};

export const EPILOGUE: EpilogueData = {
  name: '领航员 · 星',
  portrait: {
    neutral: '/story/navigator-neutral.webp',
    smile: '/story/navigator-smile.webp',
    serious: '/story/navigator-serious.webp',
    battle: '/story/navigator-battle.webp',
  },
  mood: 'smile',
  text: '航标重新亮了起来。三位舰长留下的并非宣战，而是一张被母巢截断的求救坐标——我们的下一程，已经在星图上了。',
};

// 僚机无线电：战斗中不定期飘出，绝不停下游戏（对应 #comm 行）。
// 人设：表面温柔体贴的女飞行员，话语像在“安抚”，实则高效果断、下手干净；
// 偶尔对舰长轻轻毒舌。纯随机池，结构保持数组不变。
export const WINGMAN: WingmanData = {
  name: '僚机 · 赤羽',
  // 立绘：成年萌系女飞行员，四种情绪各一张；无线电框按 mood 取对应图。
  portrait: {
    neutral: '/story/wingman-neutral.webp',
    smile: '/story/wingman-smile.webp',
    serious: '/story/wingman-serious.webp',
    battle: '/story/wingman-battle.webp',
  },
  // 台词按情绪分组：wingmanLine 先选 mood 再在组内随机抽。
  // 人设：表面温柔体贴的女飞行员，话语像在“安抚”，实则高效果断；
  // 偶尔对舰长轻轻毒舌。
  lines: {
    // serious：迎敌 / 牵制——把开火说成"帮忙""安抚"，表情认真
    serious: [
      '左翼那几台交给我，舰长您歇会儿。',
      '锁定了一台，我盯着呢，它跑不掉的。',
      '我把它牵制住，您只管往前。',
      '顺手帮您清一下，别客气。',
      '母巢的气息更近了，我替您挡在前头。',
      '雷达上那道弧光不对劲，可能是黑洞把信号折回来了。',
    ],
    // smile：胜利 / 漂亮时刻——温柔收尾
    smile: [
      '漂亮的一击！我记下了，下次还这么打。',
      '清场完毕，您看，多省心。',
      '这一轮交给赤羽就好，舰长请放松。',
      '它已经不吵了，您继续。',
      '赤羽在线，精神满格，请您放心。',
      '我的新翼片亮起来了，升级后的样子好看吗？',
    ],
    // neutral：战斗中的温柔反差，嘴上安抚，手上灭口
    neutral: [
      '正在安抚目标，请稍等，已经安静了。',
      '别怕，这一下不疼的。',
      '小伤而已，我帮您处理掉就好。',
      '深呼吸，剩下的交给我。',
      '算好了，建议您信任我。',
      '等任务结束，陪我去看一次真正的土星环吧。',
    ],
    // battle：毒舌（只对舰长，亲昵不刻薄）+ 开火时的俏皮狠话
    battle: [
      '舰长，您刚才那波走位有点散哦。',
      '能量又见底啦，我习惯啦，慢点冲。',
      '您这瞄准，比上次稳了一点点呢。',
      '别硬扛，躲在我后面也是战术。',
      '舰长，下次开火前先让我标记一下嘛。',
    ],
    // kill：敌人被玩家击杀时的俏皮狠话，嘴上安抚，手上灭口，冷酷又亲昵
    kill: [
      '目标已安抚完毕，请您过目。',
      '又一台安静了，舰长真利落。',
      '它刚才还想说话来着，现在我帮它省了。',
      '这台就当赤羽替您收的尾，不用谢。',
      '安静了。舰长，我们继续往前。',
    ],
    // playerHit：舰长受击时的温柔安抚——心疼裹在冷静里，偶尔轻毒舌
    playerHit: [
      '舰长没事吧？我帮您盯着那台。',
      '微微擦伤，赤羽为您记下了，下次躲快点哦。',
      '疼一下就好，别硬撑，剩下的交给我。',
      '我算过了，这一下不碍事，您别皱眉。',
      '受惊了？那台我已经锁定，它跑不掉了。',
    ],
  },
};

// BOSS 战中的嘲讽台词，按 BOSS_KINDS 的 kind 索引抽取，叠在登场狠话之外周期播放。
export const BOSS_TAUNTS: Record<number, string[]> = {
  0: [
    '呱。舰队礼仪第一条：先投降，再排队。',
    '别盯着我的王冠看，它可是正经军衔。',
    '靠近环阵，你的小飞机会变成睡莲叶。',
  ],
  1: [
    '嘎！想绕后？本舰长的余光可是三百六十度。',
    '别跑，我只是想在你的机翼上签个名。',
    '再躲一次，我就认真拍翅膀了！',
  ],
  2: [
    '别怕，星丝只是想把你留下来陪我。',
    '你每躲一次，我就多织一颗小星星。',
    '嘘……母巢正在梦见你。',
  ],
};

// 波次里程碑采用非阻塞通讯，不暂停战斗。它把序章、三位首领和黑洞
// 串成一条短战役线，同时给新敌机/新区域一个叙事理由。
export const CHAPTER_COMMS: Record<number, ChapterComm> = {
  1: { speaker: 'wingman', mood: 'smile', text: '赤羽编入右翼。第一道航标就在前面，我们一起把灯点回来。' },
  3: { speaker: 'navigator', mood: 'serious', text: '侦测到自爆蜂。它们不是在守卫航标，而是在把什么东西赶向黑洞。' },
  6: { speaker: 'wingman', mood: 'neutral', text: '青蛙舰长留下了一枚坐标碎片。奇怪……上面写着“请别相信母巢”。' },
  8: { speaker: 'navigator', mood: 'serious', text: '土星环后方出现第二组信号。橙色高速目标接近，它还在公共频道里哼歌。' },
  11: { speaker: 'wingman', mood: 'serious', text: '黑洞边缘的星光被拉成了圆环。舰长，跟住我的尾灯，别追那道假的星光。' },
  16: { speaker: 'navigator', mood: 'battle', text: '母巢开始收拢星丝。最后一段航标就在事件视界外侧——全速突入。' },
};
