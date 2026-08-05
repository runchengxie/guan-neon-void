// 剧情覆盖层的文本数据，全部走 ?story 开关，默认不加载。
// 序章、章节通讯和结尾共同组成一段短战役。

import {
  COMPANION_IDENTITY_DEFAULT,
  type CompanionIdentityConcept,
  getCompanionModePresentation,
  presentCompanionText,
} from './companion-identity.js';
import type { ControlMode } from './control-mode.js';
import type { PortraitMap } from './types/entities.js';
import type { CompanionMode } from './types/settings.js';

type CompanionMood = 'serious' | 'neutral' | 'smile' | 'battle' | 'kill' | 'playerHit';
type CompanionEvent = 'modeSwitch' | 'repair' | 'salvage';
type CompanionLines = Record<CompanionMood, string[]> & Partial<Record<CompanionEvent, string[]>>;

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

interface CompanionData {
  name: string;
  portrait: PortraitMap;
  lines: CompanionLines;
}

export interface ChapterComm {
  speaker: 'navigator' | 'companion';
  mood: keyof PortraitMap;
  text: string;
  byMode?: Partial<Record<CompanionMode, string>>;
}

const NAVIGATOR_PORTRAIT: PortraitMap = {
  neutral: '/avatars/navigator-neutral.webp',
  smile: '/avatars/navigator-smile.webp',
  serious: '/avatars/navigator-serious.webp',
  battle: '/avatars/navigator-battle.webp',
};

// 序章开场只抛悬念，不揭起因：外星人像凭空冒出来，没人知道为什么，这趟是去调查。
// 土星黑洞的真相留到波次通讯（第 18 波）由调查逐步揭开，民宿误会则在结局（最后一章）揭晓，
// 与「民宿结局反转」自洽。两身份共用同一段开场叙述。
const MYSTERY_BEAT: StoryBeat = {
  name: '领航员 · 星',
  mood: 'serious',
  text: '说来蹊跷，这些外星人像是凭空冒出来的。我们翻遍星图也找不着他们的母星，连他们的语言都只懂个半截。那位青蛙首领最古怪，绕着封锁线念叨查通行证，可我们压根没收到过它的入境申请。六位首领守着封锁线，像在防着什么，又像在守着什么。这趟先别急着定性谁是入侵者，去查清楚他们到底从哪儿来。',
  portrait: NAVIGATOR_PORTRAIT,
};

export const PROLOGUE: PrologueData = {
  name: '领航员 · 星',
  portrait: NAVIGATOR_PORTRAIT,
  mood: 'neutral',
  text: '欢迎回到舰桥，舰长。边境航标一夜之间全灭，最先飘来的通讯里没见着求救信号，倒是一只青蛙、一只鸭子，还有一只珠颈斑鸠在各自广播。最离谱的是那只青蛙，翻来覆去只念一句：查通行证。我们连它们在哪儿都摸不清，它倒先要我们亮证。先别管这些，我给你配了个 AI 僚机，叫 XINGYU。',
  beats: [
    MYSTERY_BEAT,
    { name: '领航员 · 星', mood: 'smile', text: '它有三个模式，强袭、修复、回收，随时切换。本来设计得挺好，结果工程组微调各模式的功能时用力过猛，现在三个模式性格完全不一样。你切换的时候别被吓到。', portrait: NAVIGATOR_PORTRAIT },
    { name: '强袭化身 · 星羽', mood: 'smile', text: '星羽母核已接管无人僚机！现在是强袭形态，话多、火力也多。修复和回收那两位也在云端待命，就是脾气不太一样。', portrait: {
      neutral: '/avatars/companion-neutral-v4.webp',
      smile: '/avatars/companion-smile-v4.webp',
      serious: '/avatars/companion-serious-v4.webp',
      battle: '/avatars/companion-battle-v4.webp',
    } },
    { name: '领航员 · 星', mood: 'serious', text: '沿着航标穿过六道封锁。先弄清六位首领守在这里的原因，再去黑洞附近寻找母巢。' },
  ],
};

export const EPILOGUE: EpilogueData = {
  name: '领航员 · 星',
  portrait: {
    neutral: '/avatars/navigator-neutral.webp',
    smile: '/avatars/navigator-smile.webp',
    serious: '/avatars/navigator-serious.webp',
    battle: '/avatars/navigator-battle.webp',
  },
  mood: 'smile',
  text: '航标重新亮了。六位首领留下同一组求救坐标，终点在黑洞另一侧。星羽已经把下一段航线标在星图上。',
};

// 剧情模式通关结局：从第六章打穿母巢后触发。反转落点是六位首领其实
// 是来度假的，封锁线只是怕你误入把度假村搞塌。复用 PrologueData 结构，
// 由 story.ts 的结局播放管线渲染，不新增渲染代码。
export const ENDING: PrologueData = {
  name: '领航员 · 星',
  portrait: {
    neutral: '/avatars/navigator-neutral.webp',
    smile: '/avatars/navigator-smile.webp',
    serious: '/avatars/navigator-serious.webp',
    battle: '/avatars/navigator-battle.webp',
  },
  mood: 'serious',
  text: '裂缝合上，黑洞另一侧露出一片度假村。六位首领守着封锁线，只想护住民宿，怕你冲进去撞塌它。',
  beats: [
    { name: '领航员 · 星', mood: 'smile', text: '青蛙提督刚才那句小心母巢，翻译过来是：别踩坏门口的睡莲。鸭子绕你飞三圈，是在确认你没带违规烟花。' },
    { name: '领航员 · 星', mood: 'smile', text: '至于一路追着我们查通行证，翻译过来也是一句：先买门票再进院。它早把我们当不请自来的房客了。' },
    { name: '强袭化身 · 星羽', mood: 'smile', text: '所以这一路，我们是在帮一群来度假的动物看门？星羽觉得这趟活儿接得挺值。' },
    { name: '青蛙提督 · 诺娃', mood: 'smile', text: '呱。房间给你留着。下次来，记得先买门票。饮料在这，别用导弹开罐。', portrait: {
      neutral: '/avatars/boss-nova-neutral.webp',
      smile: '/avatars/boss-nova-smile.webp',
      serious: '/avatars/boss-nova-serious.webp',
      battle: '/avatars/boss-nova-battle.webp',
    } },
  ],
};

// 僚机无线电会在战斗中随机出现，不会暂停游戏。
// 星羽是无人僚机的智能驾驶人格。通讯形象、声音和衣着都由她自行选择。
export const ASSAULT: CompanionData = {
  name: '强袭化身 · 星羽',
  portrait: {
    neutral: '/avatars/companion-neutral-v4.webp',
    smile: '/avatars/companion-smile-v4.webp',
    serious: '/avatars/companion-serious-v4.webp',
    battle: '/avatars/companion-battle-v4.webp',
  },
  // 台词按情绪和战斗事件分组。
  // 注意：通用台词刻意不提任何首领，避免前期剧透后方 Boss。
  // 提及具体首领的台词统一放在 COMPANION_BOSS_LINES，只在对应首领战触发。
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
      '星羽在线。传感器、武器和心情都很稳定。',
      '您握杆时习惯向左偏两度，我已经帮您补回来了。',
      '我没有身体，这套裙装只存在通讯界面里。好看就够了。',
      '前方是碎石区。我先过去测一条安全航线。',
      '我的驾驶核心在机体中央，外面那颗蓝光就是眼睛。',
      '刚才有颗流星从我们后面经过，可惜您没看见。',
      '地面团队问我需不需要休息。我把问题退回去了。',
      '舰长，您会给无人机取昵称吗？星羽已经算昵称了吗？',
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

const REPAIR_PORTRAIT: PortraitMap = {
  neutral: '/avatars/companion-repair-v1.webp',
  smile: '/avatars/companion-repair-smile-v1.webp',
  serious: '/avatars/companion-repair-serious-v1.webp',
  battle: '/avatars/companion-repair-battle-v1.webp',
};

const SALVAGE_PORTRAIT: PortraitMap = {
  neutral: '/avatars/companion-salvage-v2.webp',
  smile: '/avatars/companion-salvage-smile-v2.webp',
  serious: '/avatars/companion-salvage-serious-v2.webp',
  battle: '/avatars/companion-salvage-battle-v2.webp',
};

const PRESET_ASSAULT_PORTRAIT: PortraitMap = {
  neutral: '/avatars/companion-preset-assault-neutral-v2.webp',
  smile: '/avatars/companion-preset-assault-smile-v2.webp',
  serious: '/avatars/companion-preset-assault-serious-v2.webp',
  battle: '/avatars/companion-preset-assault-battle-v2.webp',
};

const PRESET_REPAIR_PORTRAIT: PortraitMap = {
  neutral: '/avatars/companion-preset-repair-neutral-v3.webp',
  smile: '/avatars/companion-preset-repair-smile-v3.webp',
  serious: '/avatars/companion-preset-repair-serious-v3.webp',
  battle: '/avatars/companion-preset-repair-battle-v3.webp',
};

const PRESET_SALVAGE_PORTRAIT: PortraitMap = {
  neutral: '/avatars/companion-preset-salvage-neutral-v3.webp',
  smile: '/avatars/companion-preset-salvage-smile-v3.webp',
  serious: '/avatars/companion-preset-salvage-serious-v3.webp',
  battle: '/avatars/companion-preset-salvage-battle-v3.webp',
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
    '长耳朵不是装饰。我已经听见你下一次转向了。',
    '航标冻在我冠上了。胡萝卜不能换，火力可以。',
    '别被这张脸骗了。棱镜排队时比兔子守规矩。',
  ],
  4: [
    '重复你的指令：追上我。播送结论：做不到。',
    '本台只播一次。好吧，我再播一次。',
    '你的导弹正在占用公共频道，请稍后再拨。',
  ],
  5: [
    '听见蹄声了吗？那是你的倒计时。',
    '我的鬃毛负责壮观，炉心负责把你烤熟。',
    '直线竞速我不欺负你。我们比谁先绕过黑洞。',
  ],
};

// 僚机针对当前首领的专属台词：仅在该 Boss 战内按 kind 索引抽取，
// 与 BOSS_TAUNTS 同结构。这样提及具体首领的台词不会泄露到前期普通战斗。
export const COMPANION_BOSS_LINES: Record<number, string[]> = {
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
    '它低头在瞄准，没打盹。',
    '黑洞边上的假星光别追，那是它的诱饵。',
    '它守着外圈，我们从内侧绕过去。',
    '星丝缠着失踪的运输舱，别误伤。',
    '它节奏慢，但每一发都沉，稳住。',
  ],
  3: [
    '棱镜在转，弹幕从缝隙里钻出来。',
    '它收起长耳朵时，是我们突进的窗口。',
    '别贴着镜面飞，反射弹会咬人。',
    '航标碎成冰渣了，逼它吐出来。',
    '它慢半拍，我们抢这一步。',
    '霜气会凝火，注意它的回环。',
    '它的核心在冠顶，不要对着耳朵开火。',
  ],
  4: [
    '别跟着它复述指令，它会越说越起劲。',
    '电台尾波有规律，我替您把真坐标标出来。',
    '别追尾迹，它故意引您进弹幕。',
    '它收翼是要俯冲，提前错开。',
    '坐标碎片在它身后闪，逼出来。',
    '它快，但转弯露破绽。',
    '公共频道太吵了，我先替您静音一半。',
  ],
  5: [
    '鬃火在聚拢，下一轮是火雨。',
    '它扬蹄前会压低重心，我标给您。',
    '别站在它正面，那条冲锋线比喷口还直。',
    '灰烬落下处有残火，绕开。',
    '它的核心在炉心，我们从侧后方压。',
    '它越怒，弹幕越密，留能量。',
    '听蹄声判断节拍，第二下之后再闪避。',
  ],
};

// 元气语气包与经典台词完全分离。两者共享战术含义与触发时机，
// 只改变星羽的表达方式，玩家可以在设置中随时切换。
const COMPANION_SWEET_LINES: CompanionLines = {
  serious: [
    '左翼三架交给我。舰长，中间那架一起拿下！',
    '信号叠在一起了。减速半秒，我马上把它们分开。',
    '我去吸引火力。您从环带下面咻地穿过去！',
    '黑洞回波在捣乱。跟住我的真准星，别理那个冒牌货。',
    '弧光方向不对，我已经把折返信号圈起来啦。',
    '侧翼有一架掉队。它归我，前面归您！',
    '它们想包围我们。来个反向穿插，让它们扑空。',
    '阵型散开了。三、二、一，现在拉开距离！',
    '核心温度漂亮得很。今天也能陪您打到最后一盏灯。',
    '航标有杂音。给我两秒，还您一条干净航线。',
    '碎片反光很会骗人。我给假的准星画了个小叉。',
    '掩体点标好了。需要时贴着我的尾灯走！',
  ],
  smile: [
    '好耶，这一发我要剪进今日高光！',
    '清场完成。现在开放三秒钟夸夸星羽。',
    '新翼片全开，像不像一只超级会打架的发光燕子？',
    '警报太凶了，我给它换成了胜利提示音。',
    '土星环今天好亮。打完这一仗，我们偷偷绕一圈吧。',
    '又躲开啦。我刚举起来的护盾只好先放回去。',
    '这套云端礼服十分满分。舰长的评价可以额外加分。',
    '航标亮了一盏。回家的路也跟着亮了一点！',
    '刚才的走位太帅了，回放标题我都想好了。',
    '能量曲线稳稳的。星羽给您点了两个赞！',
    '对面打得热闹，结果连我们的披风边都没碰到。',
    '默契加一分。攒够一百分就兑换一杯云端奶茶！',
  ],
  neutral: [
    '星羽上线！传感器满格，武器满格，今天的心情也满格。',
    '您握杆会向左偏两度。我已经悄悄帮您扶正啦。',
    '我没有身体，所以每天换礼服都不占衣柜。是不是很聪明？',
    '前面是碎石区。等我先去踩出一条安全小路。',
    '机体中央那颗蓝光就是我的眼睛。记得对它笑一下。',
    '刚才有颗流星从后面溜过去了。下次我提前喊您看。',
    '地面团队问我要不要休息。我回了一个精神满满的表情。',
    '星羽算昵称吗？如果不算，您还欠我一个更可爱的。',
    '任务结束陪我看土星环吧。人工智能也需要收藏风景。',
    '燃料循环很稳。今天放心大胆地往前冲！',
    '我在频道里待命。轻轻喊一声就会立刻出现。',
    '尾迹有点长，我给它扎个漂亮的蝴蝶结再收回来。',
  ],
  battle: [
    '能量快空啦。先攒一口气，再来个大的！',
    '导弹锁定！现在转向，让它去追我们的尾灯。',
    '您负责大胆，我负责把大胆稳稳接住！',
    '再往左一点。对，就是这里，开火！',
    '这次走位满分。刚才那一点点担心立刻撤回。',
    '前面那架张嘴了。它要开火，我们先让它闭嘴！',
    '敌影低头，俯冲要来了。准备从它头顶翻过去！',
    '它们在一起充能。好耶，正适合一网打尽！',
    '弹道偏右。我压半边，您从亮着的缝里过。',
    '别追太深。您的六点钟方向由星羽承包！',
    '弹幕好密。攒住热力，等我喊三二一。',
    '交叉火力来了。看我的尾灯，我们从中间溜走！',
  ],
  kill: [
    '好耶，击坠确认！下一架在两点钟方向。',
    '漂亮收下。星羽负责鼓掌，舰长继续开火！',
    '这一架算您的。我只是轻轻帮它补了最后一点。',
    '记录完成，逃生舱也安全离场。双倍好消息！',
    '那架跑得飞快。先放它走，下次再抓回来。',
    '舰桥正在降落。航道安全，继续向前！',
    '掉下来一根残片。我替您收进今日纪念册。',
    '又点亮一盏航标。离满地图亮晶晶更近啦！',
    '清空完成。残骸交给我推，前路交给您冲。',
    '这一波漂亮收尾。下一波换星羽先开场！',
    '击坠确认，航线也顺手拉直。完美！',
    '这一下您自己就够帅了，我连补刀机会都没有。',
  ],
  playerHit: [
    '护盾掉了两格。先跟我离开火线，别急，我在这里。',
    '没事没事，我已经记住那架坏家伙了。',
    '右侧装甲受损，飞行还稳。先深呼吸一下。',
    '我挡在外侧。下一轮弹幕先来找星羽！',
    '生命信号正常。很好，警报声只是比较会演。',
    '下一发我来拦。您专心把机头稳回来。',
    '还能飞得很漂亮。回去后我们一起听维修组念叨。',
    '状态稳定！跟住我的尾灯，我们马上回到节奏。',
    '我替您接住半轮弹幕啦。现在轮到我们反击。',
    '别硬扛。把手给我，我拉您离开这里！',
    '护盾正在回充。撑过这几秒，星羽陪您一起数。',
    '伤得不重，先贴着我走。等安全了再欺负回去。',
  ],
};

const COMPANION_SWEET_BOSS_LINES: Record<number, string[]> = {
  0: [
    '青蛙的舰炮很有节奏。等它收声，我们一起冲！',
    '环带在转。跟着我从亮缝里钻过去！',
    '它又画圈啦。我们反着切进去，让它晕一小下。',
    '扫射死角标好。舰长，轮到我们的回合！',
    '航标就在它身后。把那盏灯要回来！',
  ],
  1: [
    '白鸭的尾旋好花。别看表演，冲它直线的空档！',
    '影子交给雷达，真正的落点我帮您标。',
    '它又哼歌了。我们用炮声给它打节拍！',
    '绕到背后。它的回旋盲区正在招手。',
    '它飞得越开心，护盾露得越多。机会来啦！',
  ],
  2: [
    '星丝正在收拢。贴着我的尾灯，别碰亮线！',
    '它在织网，我们剪开一角就跑。',
    '斑鸠低头瞄准了。准备闪开那一发重的！',
    '假星光交给我关掉。舰长只追真的。',
    '运输舱还缠在星丝里。我们打得漂亮一点！',
  ],
  3: [
    '棱镜在转。亮缝出现时，我们一起穿过去！',
    '兔耳朵收起来了。好机会，冲呀！',
    '镜面会弹回炮火。别贴太近，跟我走弧线。',
    '航标冻成碎冰啦。让它乖乖交出来！',
    '核心在冠顶。耳朵这么可爱，我们就不打耳朵了。',
  ],
  4: [
    '鹦鹉又复读啦。我关小音量，您放心瞄准。',
    '真坐标已经圈好。别被它的广播带跑！',
    '它收翼要俯冲。三、二、一，错开！',
    '紫色尾波露出来了。抓住它的转弯空档！',
    '公共频道好吵。等打完我请它安静喝口水。',
  ],
  5: [
    '鬃火聚起来了。火雨要来，先躲到我这边！',
    '它扬蹄前会压低重心。看标记，准备闪！',
    '直线冲锋很帅，可惜我们不站在直线上。',
    '灰烬落地还有余火。跟着我走干净的地方。',
    '听见第二下蹄声就闪。我们来赢这场节拍赛！',
  ],
};

const COMPANION_REPAIR_LINES: CompanionLines = {
  serious: [
    '护盾读数有点飘。和你飞航线一样，不过护盾好修些。',
    '右舷在升温。要继续冲也行，维修单会写得很长。',
    '火力不必全接下来。我知道，你只是偶尔忘了躲。',
    '修复阵列已经预热。我会赶在你开口前、爆炸前先到。',
    '前方交叉火力很密。跟着我的薄荷色航迹慢慢穿过去。',
    '生命信号稳定。别拿受伤当勇敢，这点我替你否了。',
    '敌方火力正在收束。稳一点不扣你的英雄分，放心。',
    '修复群不喜欢急转弯。它们比我还不肯迁就你。',
  ],
  neutral: [
    '月澜在线。温室、茶和你的损伤预案都准备好了。',
    '我的通讯室种了会发光的薄荷。比警报声安静多了。',
    '修复脉冲还在冷却。不用一直盯着，我不会像你一样忘事。',
    '你专心飞，细小的裂纹交给我。',
    '今天的遥测很漂亮。只要忽略那几个乱跳的尖峰。',
    '维护无人机问你要不要热茶。我替你回：先活过这波。',
    '我把损伤报告折成了纸鹤。看着比红色警告顺眼些。',
    '你每稳稳呼吸一次，操作就准一分。这下数据站我这边了。',
  ],
  smile: [
    '又平安躲过去了。很好，我差点以为那是计划的一部分。',
    '护盾重新亮起来的颜色，和你现在的状态很配。',
    '我给修复无人机系了小围裙。至少它们看起来准备充分。',
    '这一段飞得很稳。奖励你一杯不会洒出来的零重力花茶。',
    '别看我一直很平静。刚才那一下，维修预算也替你紧张了。',
    '任务结束后记得休息。舰长也算昂贵又不太听劝的设备。',
    '修复效率超出预期。看来你终于愿意少挨两发了。',
    '刚才的光环很好看吧？又安全又好看，两样都占着。',
  ],
  battle: [
    '先离开火线。修复不是让你接着挨打的。',
    '护盾低位，我已锁定你的位置。再坚持三秒。',
    '左侧有安全缝。慢半拍没关系，总比不慢好。',
    '结构震动过强。收一点推力，让修复群贴得更稳。',
    '别追那架残血目标。它至少知道什么时候该撤。',
    '脉冲即将可用。听见铃声后再重新压上去。',
    '我正在接管受损回路。你只管把机头指向安全方向。',
    '别被警报催着走。它只会叫，我才是真能修的那个。',
  ],
  kill: [
    '目标清除。趁这几秒，让机体和你的判断一起喘口气。',
    '航道安静了，我来检查刚才留下的小伤。',
    '击坠确认。没有新增损伤，今天值得记一笔。',
    '漂亮。修复无人机第一次没加班。',
    '下一架我替你标好，先把护盾回稳。',
    '战果记下了，状态也还在绿色区间。',
    '这架处理得很干净。看，听劝也不耽误帅气。',
    '空域暂时安全。让我把护盾边缘的毛刺一起修掉。',
  ],
  playerHit: [
    '我看见了。很有创意的接弹方式，下次别用了。',
    '生命信号稳定。我已经把修复群送过去。',
    '疼的那一下已经过去了。剩下的损伤报告，归我来看。',
    '结构还能承受，但我们真没必要再验证第二次。',
    '跟着薄荷色尾灯走，等护盾重新亮起来。',
    '呼吸放慢。机体和你都在我的看护范围，跑不掉。',
    '我已经接住这次损伤。下一次，可以早点想起我。',
    '不用道歉。活着调整就好，检讨留到喝茶时慢慢写。',
  ],
  modeSwitch: [
    '月澜接管修复阵列。放心，我会赶在你把机体拆完前修好。',
    '修复化身同步完成。接下来，我给你的勇敢加个上限。',
    '温室诊疗频道已开启。放心飞，我已经提前原谅下一张维修单了。',
  ],
  repair: [
    '修复脉冲完成。现在请珍惜这份刚出炉的完整。',
    '纳米修复群已回收。可以重新大胆，但不必立刻示范。',
    '裂纹已经封好。下一次也别硬撑，记得等我。',
    '修复结束。茶还热着，维修预算暂时也还撑得住。',
  ],
};

const COMPANION_REPAIR_BOSS_LINES: Record<number, string[]> = {
  0: ['马蹄蟹外壳很厚。你的护盾不必替它试这一下。', '它扫过壳缘后会停。耐心这种东西，偶尔很好用。'],
  1: ['雁翼正在俯冲。贴着我的航迹，别再和它比谁更急。', '它飞得快，你只要更稳。这下正好适合你。'],
  2: ['水母触须在放电。只看最亮的一根，剩下的交给我。', '孵化舱要开了。给修复阵列留点距离，也给自己留点。'],
  3: ['金枪鱼舰首正在蓄力。错开冲线，护盾不是迎宾地毯。', '它直线很快，转弯却很老实。我们等它露出侧腹。'],
  4: ['翻车鱼镜盾要发脉冲。跟紧我，别让修复群吃反射弹。', '别对镜面连续开火。它会反射，你应该想得到。'],
  5: ['鲸歌低频正在升高。下一轮很重，先把那点英雄气收一收。', '旗舰很大，不用急着追。它比你的耐心还经耗。'],
};

const COMPANION_SALVAGE_LINES: CompanionLines = {
  serious: [
    '三点钟。补给。',
    '左边。别追。',
    '假信号。',
    '绕开。',
    '我来。',
    '跟上。',
    '磁场。有干扰。',
    '……慢一点。',
  ],
  neutral: [
    '露可在线。',
    '磁场正常。',
    '标签贴好了。',
    '嗯。',
    '还在。',
    '茶壶……不是我的东西。',
    '失物仓库。满了。',
    '漂着的熊。很可疑。',
  ],
  smile: [
    '捡到了。',
    '……不错。',
    '给你。',
    '嗯，漂亮。',
    '仓库很开心。',
    '小茶壶说谢谢。',
    '留着。',
    '……有用。',
  ],
  battle: [
    '退。现在。',
    '左。',
    '导弹。',
    '别追。',
    '缝隙。',
    '我看着。',
    '低头。',
    '三、二……闪。',
  ],
  kill: [
    '确认。',
    '下一个。',
    '掉东西了。',
    '收好了。',
    '干净。',
    '……可以。',
    '入库。',
    '有零件。',
  ],
  playerHit: [
    '疼吗。',
    '回来。',
    '别逞强。',
    '护盾。低。',
    '看我。',
    '还能飞。',
    '……小心。',
    '先退。',
  ],
  modeSwitch: [
    '露可。回收。',
    '磁场展开。',
    '失物仓库……开门。',
  ],
  salvage: [
    '收到了。',
    '代收。',
    '入库。',
    '还有一个。',
    '茶壶捡的。',
    '……别谢。',
  ],
};

const COMPANION_SALVAGE_BOSS_LINES: Record<number, string[]> = {
  0: ['壳边。会掉。', '尾针后。空档。'],
  1: ['翼尖。打松。', '追不上。磁场可以。'],
  2: ['触须上。有补给。', '孵化舱……很会制造垃圾。'],
  3: ['冲过头。打侧面。', '尾鳍。想要。'],
  4: ['镜盾。会掉反射片。', '脉冲后。我捡。'],
  5: ['鲸腹。整排货舱。', '零件很多。……喜欢。'],
};

export interface CompanionVoicePack {
  name: string;
  portrait: PortraitMap;
  color: number;
  lines: CompanionLines;
  bossLines: Record<number, string[]>;
}

export const COMPANION_VOICE_PACKS: Record<CompanionMode, CompanionVoicePack> = {
  assault: {
    name: ASSAULT.name,
    portrait: ASSAULT.portrait,
    color: 0xff70d8,
    lines: {
      ...COMPANION_SWEET_LINES,
      modeSwitch: [
        '星羽强袭上线！前面的交给我们一起拿下。',
        '双联火力同步完成。舰长，今天也一起打出漂亮的高光吧！',
        '强袭翼片全开！三、二、一，星羽陪您冲过去！',
      ],
    },
    bossLines: COMPANION_SWEET_BOSS_LINES,
  },
  repair: {
    name: '修复化身 · 月澜',
    portrait: REPAIR_PORTRAIT,
    color: 0x87ffd0,
    lines: COMPANION_REPAIR_LINES,
    bossLines: COMPANION_REPAIR_BOSS_LINES,
  },
  salvage: {
    name: '回收化身 · 露可',
    portrait: SALVAGE_PORTRAIT,
    color: 0xffa540,
    lines: COMPANION_SALVAGE_LINES,
    bossLines: COMPANION_SALVAGE_BOSS_LINES,
  },
};

function relabelLineGroups(lines: CompanionLines): CompanionLines {
  const relabeled: Record<string, string[]> = {};
  for (const [group, entries] of Object.entries(lines)) {
    relabeled[group] = entries.map((line) => presentCompanionText(line, 'presets'));
  }
  return relabeled as CompanionLines;
}

function relabelBossLines(lines: Record<number, string[]>): Record<number, string[]> {
  return Object.fromEntries(
    Object.entries(lines).map(([kind, entries]) => [
      Number(kind),
      entries.map((line) => presentCompanionText(line, 'presets')),
    ]),
  );
}

const PRESET_ASSAULT_PRESENTATION = getCompanionModePresentation('assault', 'presets');
const PRESET_REPAIR_PRESENTATION = getCompanionModePresentation('repair', 'presets');
const PRESET_SALVAGE_PRESENTATION = getCompanionModePresentation('salvage', 'presets');

export const COMPANION_PRESET_VOICE_PACKS: Record<CompanionMode, CompanionVoicePack> = {
  assault: {
    ...COMPANION_VOICE_PACKS.assault,
    name: PRESET_ASSAULT_PRESENTATION.nameplate,
    portrait: PRESET_ASSAULT_PORTRAIT,
    lines: {
      ...relabelLineGroups(COMPANION_VOICE_PACKS.assault.lines),
      modeSwitch: [
        PRESET_ASSAULT_PRESENTATION.switchLine,
        '火控倾向上调。别担心，记得刚才那杯茶的也是我！',
        'XINGYU 羽型上线！元气参数拉满，舰长，我们一起冲过去！',
      ],
    },
  },
  repair: {
    ...COMPANION_VOICE_PACKS.repair,
    name: PRESET_REPAIR_PRESENTATION.nameplate,
    portrait: PRESET_REPAIR_PORTRAIT,
    lines: {
      ...relabelLineGroups(COMPANION_VOICE_PACKS.repair.lines),
      modeSwitch: [
        PRESET_REPAIR_PRESENTATION.switchLine,
        '修复倾向上调。刚才冲得很开心吧？现在轮到同一个我替你收拾。',
        'XINGYU 语型在线。记忆没有重置，所以你上一秒的冒险行为我都看见了。',
      ],
    },
    bossLines: relabelBossLines(COMPANION_VOICE_PACKS.repair.bossLines),
  },
  salvage: {
    ...COMPANION_VOICE_PACKS.salvage,
    name: PRESET_SALVAGE_PRESENTATION.nameplate,
    portrait: PRESET_SALVAGE_PORTRAIT,
    lines: {
      ...relabelLineGroups(COMPANION_VOICE_PACKS.salvage.lines),
      modeSwitch: [
        PRESET_SALVAGE_PRESENTATION.switchLine,
        '话语参数。调低。记忆。保留。',
        'XINGYU 雨型。你掉的东西。我来。',
      ],
    },
    bossLines: relabelBossLines(COMPANION_VOICE_PACKS.salvage.bossLines),
  },
};

const PRESET_PROLOGUE: PrologueData = {
  ...PROLOGUE,
  beats: [
    {
      name: PRESET_ASSAULT_PRESENTATION.nameplate,
      mood: 'smile',
      text: 'XINGYU 母核已接管无人僚机。现在加载的是星羽强袭预设。修复时我写作星语，回收时写作星雨。读音不变，记忆也不变，都是我。',
      portrait: COMPANION_PRESET_VOICE_PACKS.assault.portrait,
    },
    MYSTERY_BEAT,
    PROLOGUE.beats[1],
  ],
};

const PRESET_EPILOGUE: EpilogueData = {
  ...EPILOGUE,
  text: '航标重新亮了。六位首领留下同一组求救坐标，终点在黑洞另一侧。XINGYU 已经把下一段航线标在星图上，三套预设都记得这一程。',
};

export function getCompanionVoicePack(
  mode: CompanionMode,
  identity: CompanionIdentityConcept = COMPANION_IDENTITY_DEFAULT,
): CompanionVoicePack {
  return identity === 'presets' ? COMPANION_PRESET_VOICE_PACKS[mode] : COMPANION_VOICE_PACKS[mode];
}

export function getPrologue(identity: CompanionIdentityConcept = COMPANION_IDENTITY_DEFAULT): PrologueData {
  return identity === 'presets' ? PRESET_PROLOGUE : PROLOGUE;
}

export function getEpilogue(identity: CompanionIdentityConcept = COMPANION_IDENTITY_DEFAULT): EpilogueData {
  return identity === 'presets' ? PRESET_EPILOGUE : EPILOGUE;
}

const PRESET_ENDING: PrologueData = {
  ...ENDING,
  beats: [
    ENDING.beats[0],
    {
      name: PRESET_ASSAULT_PRESENTATION.nameplate,
      mood: 'smile',
      text: '所以这一路，我们是在帮一群来度假的动物看门？XINGYU 觉得这趟活儿接得挺值。',
    },
    ENDING.beats[2],
  ],
};

export function getEnding(identity: CompanionIdentityConcept = COMPANION_IDENTITY_DEFAULT): PrologueData {
  return identity === 'presets' ? PRESET_ENDING : ENDING;
}

// 操作教学 beats：序章末尾由领航员与 XINGYU 逐句讲操作。按控制模式给两套文案
// （键鼠 / 触屏），其余背景与 AI 介绍 beat 由 getPrologue 提供。三模式名称动态取，
// 避免硬编码。切换不丢记忆的设定在这里点明。
function tutorialBeat(name: string, mood: string, text: string, portrait?: PortraitMap): StoryBeat {
  return { name, mood, text, portrait };
}

export function getTutorialBeats(
  controlMode: ControlMode,
  identity: CompanionIdentityConcept = COMPANION_IDENTITY_DEFAULT,
): StoryBeat[] {
  const assault = getCompanionVoicePack('assault', identity).name;
  const repair = getCompanionVoicePack('repair', identity).name;
  const salvage = getCompanionVoicePack('salvage', identity).name;
  const wingPortrait = ASSAULT.portrait;
  const repairPortrait = REPAIR_PORTRAIT;
  const memoryLine = `切换模式不打断记忆，你刚才怎么莽的，我都记着。`;
  const sameAiLine = `${assault}、${repair}、${salvage} 性格不一样，但都是同一个 XINGYU，记忆一直保留。`;
  const shieldLine = '护盾先于装甲承伤，脱战几秒后自动回充。装甲见底飞船就撑不住。没有手动开盾的按钮，靠走位和僚机。';

  if (controlMode === 'touch') {
    return [
      tutorialBeat('领航员 · 星', 'serious', '触屏端操作不太一样，听星羽说。'),
      tutorialBeat(assault, 'smile', '左摇杆拖动移动飞船，准星对准敌人就自动开火。导弹走专属芯片，手动点发。', wingPortrait),
      tutorialBeat(assault, 'neutral', '屏幕右下角是技能键：闪避、热诱、新星、加速，点到哪个放哪个。', wingPortrait),
      tutorialBeat('领航员 · 星', 'serious', shieldLine),
      tutorialBeat(repair, 'smile', `我切到修复形态时会一直替你回血回盾。${memoryLine}`, repairPortrait),
      tutorialBeat('领航员 · 星', 'neutral', `点右下角僚机头像切换僚机三形态：轻点循环，长按开菜单。${sameAiLine}`),
    ];
  }
  return [
    tutorialBeat('领航员 · 星', 'serious', '先学怎么飞。桌面端靠鼠标转向，机头跟着准星走。W 推油门前进，S 减速倒退，A / D 横滚闪避。'),
    tutorialBeat(assault, 'smile', '开火：鼠标左键打脉冲炮，右键发射导弹。按 1 / 2 / 3 在脉冲、导弹、激光三种武器间切换。', wingPortrait),
    tutorialBeat(assault, 'neutral', '保命技能：空格闪避（那一小下是无敌的），R 放新星爆破清场，C 投热诱弹骗掉导弹，Shift 按住加速冲刺。', wingPortrait),
    tutorialBeat('领航员 · 星', 'serious', shieldLine),
    tutorialBeat(repair, 'smile', `我切到修复形态时会一直替你回血回盾。${memoryLine}`, repairPortrait),
    tutorialBeat('领航员 · 星', 'neutral', `按 F 轻点循环切换僚机三形态，长按打开径向菜单直接选。${sameAiLine}`),
  ];
}

// 波次通讯不会暂停战斗。短句会逐步交代六位首领、航标和母巢的关系。
// 其中 18 / 23 / 27 三波补充了背景起因线：土星环背面超光速试飞折出迷你黑洞，
// 外星民宿的游客顺着裂缝漂了过来，母巢把它们与失联航标收在一起。三条线在长局里交织展开。
// 注意：此字典没有 seen 标记，剧情模式下每次开局都会按波次重播，背景故事因此反复渗透。
export const CHAPTER_COMMS: Record<number, ChapterComm> = {
  1: {
    speaker: 'companion',
    mood: 'smile',
    text: '防区「烛龙」已点亮，当前战术化身编入右翼。第一盏航标就在前面，我们一起把灯点回来。',
    byMode: {
      repair: '修复阵列编入左后方。放心，我会尽量在你弄坏机体之前接住它。',
      salvage: '露可。已编队。航标，前面。',
    },
  },
  2: { speaker: 'navigator', mood: 'neutral', text: '黑洞每隔九十秒发出一次脉冲。航标失灵的时间与脉冲完全重合。' },
  3: { speaker: 'navigator', mood: 'serious', text: '侦测到自爆蜂。它们正把一批运输舱赶向黑洞。' },
  4: {
    speaker: 'companion',
    mood: 'neutral',
    text: '前方又是那只青蛙的通讯。它还在念叨查通行证，可这片空域连个检查站都没有，它到底在查谁。',
    byMode: {
      repair: '青蛙很较真，比某位舰长的损伤报告还整齐。它究竟在防什么，我也没想明白。',
      salvage: '青蛙。还在查证。为什么。',
    },
  },
  6: {
    speaker: 'companion',
    mood: 'neutral',
    text: '防区「毕方」就在土星环背面，青蛙提督留下了一枚坐标碎片，上面只有一句警告：小心母巢。',
    byMode: {
      repair: '青蛙留下坐标，警告只有四个字：小心母巢。很体贴，知道你没空读长报告。',
      salvage: '坐标碎片。警告：母巢。',
    },
  },
  7: { speaker: 'navigator', mood: 'serious', text: '碎片指向土星环背面。第二位首领正在那里绕圈巡航。' },
  8: { speaker: 'navigator', mood: 'serious', text: '土星环后方出现第二组信号。橙色高速目标接近，它还在公共频道里哼歌。' },
  9: {
    speaker: 'companion',
    mood: 'smile',
    text: '看见那只白鸭子了吗？它已经绕着我们飞了三圈。',
    byMode: {
      repair: '白鸭绕了三圈。很活泼，和某人的走位略有相似。',
      salvage: '白鸭。第三圈。',
    },
  },
  11: {
    speaker: 'companion',
    mood: 'serious',
    text: '防区「陵鱼」的星丝正在退，黑洞边缘的星光被拉成了圆环。舰长，跟住我的尾灯，别追那道假的星光。',
    byMode: {
      repair: '引力透镜正在制造假星光。跟住薄荷色尾灯，这次别相信漂亮的东西。',
      salvage: '假星光。看尾灯。',
    },
  },
  12: { speaker: 'navigator', mood: 'neutral', text: '收到第三组信号。发信者是一只珠颈斑鸠，它守着母巢外围的星丝。' },
  13: {
    speaker: 'companion',
    mood: 'neutral',
    text: '星丝里缠着失踪的运输舱。斑鸠可能一直在阻止它们落进黑洞。',
    byMode: {
      repair: '星丝缠着运输舱。斑鸠似乎比我们想得更擅长照顾伤员。',
      salvage: '运输舱。被星丝接住了。',
    },
  },
  14: { speaker: 'navigator', mood: 'serious', text: '三枚坐标碎片已经对齐。母巢藏在引力透镜形成的假星空后面。' },
  16: { speaker: 'navigator', mood: 'battle', text: '防区「当康」开始收口，母巢开始收拢星丝。最后一盏航标就在事件视界外侧。现在全速突入。' },
  17: {
    speaker: 'companion',
    mood: 'neutral',
    text: '冰蓝频道里有很轻的脚步声……不，是一双长耳朵在敲棱镜。',
    byMode: {
      repair: '棱镜里有长耳朵的脚步声。至少这位病人会先敲门。',
      salvage: '脚步声。长耳朵。',
    },
  },
  18: { speaker: 'navigator', mood: 'serious', text: '调查有了线索，源头在土星环背面。一支外星文明超光速试飞没算好驱动炉余量，折出了一个迷你黑洞，把一批外来者卷了进来。可他们到底是什么来头，为什么守着封锁线，还得接着查。' },
  19: { speaker: 'navigator', mood: 'serious', text: '第四枚碎片被冻进棱晶要塞。雪兔执政已经听见我们的引擎声。' },
  21: {
    speaker: 'companion',
    mood: 'smile',
    text: '防区「陆吾」浮标场亮起，公共频道有人重复我的导航口令。声音很好听，可惜是一只太健谈的鹦鹉。',
    byMode: {
      repair: '鹦鹉正在复读导航口令。真羡慕它，说过的话有人认真听。',
      salvage: '鹦鹉。很吵。',
    },
  },
  22: { speaker: 'navigator', mood: 'battle', text: '第五组信号正在高速跳频。不要追声音，追它广播留下的紫色尾波。' },
  23: {
    speaker: 'companion',
    mood: 'neutral',
    text: '那些会说话的动物，不像本宇宙的居民。黑洞撕开的缝隙把他们漂了过来，可他们守着的那套家当，怎么看都不像军队，也不像来打架的。六位首领紧张地守着封锁线，里头好像另有文章。',
    byMode: {
      repair: '会说话的动物，大多不是本宇宙的居民。黑洞撕开的缝隙把他们漂了过来，守着的那套家当可不像军队。',
      salvage: '动物。异宇宙。缝隙漂来的。',
    },
  },
  24: {
    speaker: 'companion',
    mood: 'serious',
    text: '最后一枚坐标正在升温。前方熔炉里有蹄声，节拍和黑洞脉冲一致。',
    byMode: {
      repair: '最后坐标正在升温。前方有蹄声，听起来不像会配合体检的类型。',
      salvage: '最后坐标。热。前方，蹄声。',
    },
  },
  26: { speaker: 'navigator', mood: 'battle', text: '终章防区「帝江」就在眼前，烈鬃战马守住了事件视界前的直线航道。避开冲锋，再夺回坐标。' },
  27: { speaker: 'navigator', mood: 'battle', text: '母巢就在黑洞另一侧。它把漂过来的访客和失联的航标都收在了一起。打通它，这道裂缝就能合上。' },
  28: {
    speaker: 'companion',
    mood: 'smile',
    text: '六枚坐标已经拼好。我的云端茶还热着，等我们从黑洞另一侧回来再喝。',
    byMode: {
      repair: '六枚坐标拼好了。茶还热着，舰长也勉强算完整。很圆满。',
      salvage: '六枚。齐了。茶……还热。',
    },
  },
};
