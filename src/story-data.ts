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

export const PROLOGUE: PrologueData = {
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

export const EPILOGUE: EpilogueData = {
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
// 人设：表面温柔体贴的 AI 僚机，话语像在"安抚"，实则高效冷酷、下手干净；
// 偶尔对舰长轻轻毒舌，并蹦出 AI 自指彩蛋。纯随机池，结构保持数组不变。
export const WINGMAN: WingmanData = {
  name: '僚机 · 赤羽',
  // 立绘：Q 版机甲头像，四种情绪各一张；无线电框（#comm-avatar）按 mood 取对应图，缺省回退 neutral。
  portrait: {
    neutral: '/story/wingman-neutral.svg',
    smile: '/story/wingman-smile.svg',
    serious: '/story/wingman-serious.svg',
    battle: '/story/wingman-battle.svg',
  },
  // 台词按情绪分组：wingmanLine 先选 mood 再在组内随机抽。
  // 人设：表面温柔体贴的 AI 僚机，话语像在"安抚"，实则高效冷酷、下手干净；
  // 偶尔对舰长轻轻毒舌，并蹦出 AI 自指彩蛋。
  lines: {
    // serious：迎敌 / 牵制——把开火说成"帮忙""安抚"，表情认真
    serious: [
      '左翼那几台交给我，舰长您歇会儿。',
      '锁定了一台，我盯着呢，它跑不掉的。',
      '我把它牵制住，您只管往前。',
      '顺手帮您清一下，别客气。',
      '母巢的气息更近了，我替您挡在前头。',
    ],
    // smile：胜利 / 漂亮时刻——温柔收尾
    smile: [
      '漂亮的一击！我记下了，下次还这么打。',
      '清场完毕，您看，多省心。',
      '这一轮交给赤羽就好，舰长请放松。',
      '它已经不吵了，您继续。',
      '赤羽在线，电量充足，请您放心。',
    ],
    // neutral：战斗中的"温柔反差"——嘴上安抚，手上灭口
    neutral: [
      '正在安抚目标，请稍等——已经安静了。',
      '别怕，这一下不疼的。',
      '小伤而已，我帮您处理掉就好。',
      '系统建议：深呼吸，剩下的交给我。',
      '计算中……建议，信任我。',
    ],
    // battle：毒舌（只对舰长，亲昵不刻薄）+ 开火时的俏皮狠话
    battle: [
      '舰长，您刚才那波走位有点散哦。',
      '能量又见底啦，我习惯啦，慢点冲。',
      '您这瞄准……比上次稳了一点点呢。',
      '别硬扛，躲在我后面也是战术。',
      '舰长，下次开火前先让我mark一下嘛。',
    ],
    // kill：敌人被玩家击杀时的俏皮狠话——嘴上"安抚"，手上灭口，冷酷又亲昵
    kill: [
      '目标已"安抚"完毕，请您过目。',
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
