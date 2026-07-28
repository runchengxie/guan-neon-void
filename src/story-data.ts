// 剧情覆盖层的文本数据，全部走 ?story 开关，默认不加载。
// 序章、章节通讯和结尾共同组成一段短战役。

import type { PortraitMap } from './types/entities.js';

type WingmanMood = 'serious' | 'neutral' | 'smile' | 'battle' | 'kill' | 'playerHit';

interface StoryBeat {
  name: string;
  mood: string;
  text: string;
  // 单个 beat 可以覆盖序章立绘，缺省时回落到序章 portrait。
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
  text: '欢迎回到舰桥，舰长。边境航标一夜之间全灭了。最后收到的三段通讯，分别来自一只青蛙、一只鸭子和一只珠颈斑鸠。',
  beats: [
    { name: '僚机智能体 · 赤羽', mood: 'smile', text: '赤羽已接管无人僚机。我还给通讯形象换了套蓝衣服，舰长要看吗？', portrait: {
      neutral: '/story/wingman-neutral.webp',
      smile: '/story/wingman-smile.webp',
      serious: '/story/wingman-serious.webp',
      battle: '/story/wingman-battle.webp',
    } },
    { name: '领航员 · 星', mood: 'serious', text: '沿着航标穿过六道封锁。先弄清六位首领守在这里的原因，再去黑洞附近寻找母巢。' },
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
  text: '航标重新亮了。六位首领留下同一组求救坐标，终点在黑洞另一侧。赤羽已经把下一段航线标在星图上。',
};

// 僚机无线电会在战斗中随机出现，不会暂停游戏。
// 赤羽是无人僚机的智能驾驶人格。通讯形象、声音和衣着都由她自行选择。
export const WINGMAN: WingmanData = {
  name: '僚机智能体 · 赤羽',
  portrait: {
    neutral: '/story/wingman-neutral.webp',
    smile: '/story/wingman-smile.webp',
    serious: '/story/wingman-serious.webp',
    battle: '/story/wingman-battle.webp',
  },
  // 台词按情绪和战斗事件分组。
  // 注意：通用台词刻意不提任何首领，避免前期剧透后方 Boss；
  // 提及具体首领的台词统一放在 WINGMAN_BOSS_LINES，只在对应首领战触发。
  lines: {
    serious: [
      '左翼三架，已经标好。您打中间，我收两边。',
      '前方信号重叠。先减速，我来拆分目标。',
      '我去压住它们的火力，您从环带下面穿过去。',
      '黑洞方向有回波，别跟着第二个准星走。',
      '雷达上那道弧光不对劲，可能是黑洞把信号折回来了。',
      '侧翼有掉队的，我替您补一下。',
      '这批敌机在抄近路，我们别被包进去。',
      '它们的阵型散了，趁现在拉开距离。',
      '僚机核心温度正常，还能陪您打很久。',
      '航标频率有杂音，我帮您滤掉一层。',
      '那团碎片会反光，别把它当成目标。',
      '我标好了掩体点，需要时贴着它走。',
    ],
    smile: [
      '这一发很漂亮。我已经存进战斗回放了。',
      '清场完成。给您三秒钟夸我。',
      '新翼片展开正常，看起来像一只会发光的燕子。',
      '刚才那声警报，我顺手调成了轻音乐。',
      '今天的土星环很亮。任务结束后，我们绕一圈再回家。',
      '您又躲开了。我刚准备替您挡一下。',
      '我给这套蓝衣服打九分，剩下一分等您评价。',
      '航标亮了一盏。我们离家又近了一点。',
      '您这走位，回放能当教学片了。',
      '能量曲线挺稳的，我偷偷给您点了个赞。',
      '对面那排火力，差点没打中我们的边。',
      '刚才那一下配合得不错，记一笔。',
    ],
    neutral: [
      '赤羽在线。传感器、武器和心情都很稳定。',
      '您握杆时习惯向左偏两度，我已经帮您补回来了。',
      '我没有身体，这套裙装只存在通讯界面里。好看就够了。',
      '前方是碎石区。我先过去测一条安全航线。',
      '我的驾驶核心在机体中央，外面那颗蓝光就是眼睛。',
      '刚才有颗流星从我们后面经过，可惜您没看见。',
      '地面团队问我需不需要休息。我把问题退回去了。',
      '舰长，您会给无人机取昵称吗？赤羽已经算昵称了吗？',
      '等任务结束，陪我去看一次真正的土星环吧。',
      '燃料循环正常，您只管往前。',
      '我在静默频段待命，随时叫我就好。',
      '尾迹拖得有点长，我帮您收一收。',
    ],
    battle: [
      '能量见底了。省着点，我可借不了给您。',
      '导弹锁定。现在转向，别等它敲门。',
      '您负责大胆，我负责把大胆修正到安全范围。',
      '再往左一点。对，就是现在。',
      '这次走位很稳，我收回刚才那句担心。',
      '前面那架张嘴了，通常意味着它要开火。',
      '那团敌影低头了，准备俯冲。',
      '对方在鼓噪，舰炮多半要一起充能。',
      '弹道偏右，我替您压住半边。',
      '别追太深，我盯着您的六点钟方向。',
      '这波来得很密，攒一发热力再说。',
      '它们开始交叉火力了，往缝隙里钻。',
    ],
    kill: [
      '目标脱离战斗，航道清出来了。',
      '收得漂亮，下一架在两点钟方向。',
      '这一架算您的，我只补了最后一下。',
      '记录完成。对方逃生舱已经离开战区。',
      '那架掉头跑了，先放它走。',
      '对面舰桥正在降落，暂时安全。',
      '掉了一根残片，我替您收进纪念册。',
      '又亮一盏航标。继续前进。',
      '清空了。我帮您把残骸推开。',
      '这一波算收尾，下一波我来盯。',
      '击坠确认。我顺手把航线标直了。',
      '漂亮，我没补刀都够了。',
    ],
    playerHit: [
      '护盾掉了两格。先离开火线，我来掩护。',
      '别急着追回去。我已经记住那架飞机了。',
      '右侧装甲受损，飞行还算稳定。',
      '我挡在您外侧。下一轮弹幕先过我这里。',
      '舰长，先呼吸。机体比警报声结实。',
      '下一发我来拦，您专心调整姿态。',
      '还能飞。回去以后，维修组大概要念您半小时。',
      '生命信号正常。很好，继续跟着我的尾灯。',
      '我替您吃了半轮弹，姿态还稳。',
      '别硬扛，我拉您一把。',
      '护盾在回充，撑过这波就好。',
      '伤得不重，继续跟着我走位。',
    ],
  },
};

// 首领战中的随机通讯，按 BOSS_KINDS 的 kind 索引抽取。
export const BOSS_TAUNTS: Record<number, string[]> = {
  0: [
    '呱。舰队礼仪第一条：先投降，再排队。',
    '别盯着帽子。这是正经军衔。',
    '再靠近一点，我就把你的飞机停在睡莲叶上。',
  ],
  1: [
    '嘎！想绕后？我歪一下头就看见了。',
    '别跑，我刚把队形排好。',
    '再躲一次，我可要扇翅膀了。',
  ],
  2: [
    '咕。你再绕一圈，我就当你在求偶。',
    '别碰那根星丝，我刚叼回来垫窝。',
    '我低头是在瞄准，没有打瞌睡。',
  ],
  3: [
    '冰棱比你想的脆，但够锋利。',
    '航标冻在我冠上了，自己来取。',
    '棱镜转起来，你连影子都躲不掉。',
  ],
  4: [
    '残翼也能划破你的航线。',
    '追我？先把我的尾迹记全。',
    '坐标碎片只闪一下，看准了。',
  ],
  5: [
    '余烬里没有投降，只有重燃。',
    '黑洞吐出来的，都比你烫。',
    '灰落下之前，先接住我的火。',
  ],
};

// 僚机针对当前首领的专属台词：仅在该 Boss 战内按 kind 索引抽取，
// 与 BOSS_TAUNTS 同结构。这样提及具体首领的台词不会泄露到前期普通战斗。
export const WINGMAN_BOSS_LINES: Record<number, string[]> = {
  0: [
    '它的舰炮有节奏，等它收一下再突进。',
    '环带在转，顺着缝隙钻比硬闯省事。',
    '它喜欢画圈，我们反着切进去。',
    '这一轮扫射有死角，我标给您看。',
    '别贪刀，它的回环装甲会咬人。',
    '航标碎片就在它身后，逼它让出来。',
    '它气定神闲，说明还有后招，留点能量。',
  ],
  1: [
    '它尾旋很花，但直线一冲就破。',
    '追它影子没用，预判它下一圈落点。',
    '橙色那道高速目标，先别和它拼速度。',
    '它哼着歌，多半在等您露出破绽。',
    '绕到它背后，它的回旋有盲区。',
    '别被它带节奏，我们走自己的线。',
    '它飞得欢，护盾反而露得勤。',
  ],
  2: [
    '星丝在收拢，别碰那些发亮的线。',
    '它在织一张网，我们拆一角就走。',
    '它低头不是在打盹，是在瞄准。',
    '黑洞边上的假星光别追，那是它的诱饵。',
    '它守着外圈，我们从内侧绕过去。',
    '星丝缠着失踪的运输舱，别误伤。',
    '它节奏慢，但每一发都沉，稳住。',
  ],
  3: [
    '棱镜在转，弹幕从缝隙里钻出来。',
    '它收束冰冠时，是我们突进的窗口。',
    '别贴着镜面飞，反射弹会咬人。',
    '航标碎成冰渣了，逼它吐出来。',
    '它慢半拍，我们抢这一步。',
    '霜气会凝火，注意它的回环。',
    '它的核心在冠顶，朝那里压。',
  ],
  4: [
    '残翼划得很乱，但落点有规律。',
    '它绕圈不留痕，我替您标出来。',
    '别追尾迹，它故意引您进弹幕。',
    '它收翼是要俯冲，提前错开。',
    '坐标碎片在它身后闪，逼出来。',
    '它快，但转弯露破绽。',
    '别和它拼速度，我们切它的线。',
  ],
  5: [
    '余烬在聚拢，下一轮是火雨。',
    '它吐火球前会鼓膛，我标给您。',
    '别站在它正面，那是喷口。',
    '灰烬落下处有残火，绕开。',
    '它的核心在炉心，我们从侧后方压。',
    '它越怒，弹幕越密，留能量。',
    '火箭别硬接，用位移错开。',
  ],
};

// 波次通讯不会暂停战斗。短句会逐步交代三位首领、航标和母巢的关系。
export const CHAPTER_COMMS: Record<number, ChapterComm> = {
  1: { speaker: 'wingman', mood: 'smile', text: '赤羽编入右翼。第一盏航标就在前面，我们一起把灯点回来。' },
  2: { speaker: 'navigator', mood: 'neutral', text: '黑洞每隔九十秒发出一次脉冲。航标失灵的时间与脉冲完全重合。' },
  3: { speaker: 'navigator', mood: 'serious', text: '侦测到自爆蜂。它们正把一批运输舱赶向黑洞。' },
  4: { speaker: 'wingman', mood: 'neutral', text: '前方有青蛙的通讯信号。它一直在重复检查通行证。' },
  6: { speaker: 'wingman', mood: 'neutral', text: '青蛙提督留下了一枚坐标碎片，上面只有一句警告：小心母巢。' },
  7: { speaker: 'navigator', mood: 'serious', text: '碎片指向土星环背面。第二位首领正在那里绕圈巡航。' },
  8: { speaker: 'navigator', mood: 'serious', text: '土星环后方出现第二组信号。橙色高速目标接近，它还在公共频道里哼歌。' },
  9: { speaker: 'wingman', mood: 'smile', text: '看见那只白鸭子了吗？它已经绕着我们飞了三圈。' },
  11: { speaker: 'wingman', mood: 'serious', text: '黑洞边缘的星光被拉成了圆环。舰长，跟住我的尾灯，别追那道假的星光。' },
  12: { speaker: 'navigator', mood: 'neutral', text: '收到第三组信号。发信者是一只珠颈斑鸠，它守着母巢外围的星丝。' },
  13: { speaker: 'wingman', mood: 'neutral', text: '星丝里缠着失踪的运输舱。斑鸠可能一直在阻止它们落进黑洞。' },
  14: { speaker: 'navigator', mood: 'serious', text: '三枚坐标碎片已经对齐。母巢藏在引力透镜形成的假星空后面。' },
  16: { speaker: 'navigator', mood: 'battle', text: '母巢开始收拢星丝。最后一盏航标就在事件视界外侧。现在全速突入。' },
};
