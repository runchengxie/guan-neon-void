// 剧情模式的对话与战斗通讯。
// 序章、章节通讯和结尾共同组成一段短战役。

import {
  getCompanionModePresentation,
} from '../companions/companion-identity.js';
import { lines, t } from '../i18n.js';
import type { PortraitMap } from '../types/entities.js';
import type { CompanionMode } from '../types/settings.js';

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

interface ChapterComm {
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
  name: t('story.name.navigator'),
  mood: 'serious',
  text: t('story.intro.mystery'),
  portrait: NAVIGATOR_PORTRAIT,
};

export const PROLOGUE: PrologueData = {
  name: t('story.name.navigator'),
  portrait: NAVIGATOR_PORTRAIT,
  mood: 'neutral',
  text: t('story.intro.welcome'),
  beats: [
    {
      name: t('story.name.assault'),
      mood: 'smile',
      text: t('story.intro.xingyu'),
      portrait: {
        neutral: '/avatars/companion-preset-assault-neutral-v2.webp',
        smile: '/avatars/companion-preset-assault-smile-v2.webp',
        serious: '/avatars/companion-preset-assault-serious-v2.webp',
        battle: '/avatars/companion-preset-assault-battle-v2.webp',
      },
    },
    MYSTERY_BEAT,
    { name: t('story.name.navigator'), mood: 'smile', text: t('story.intro.presets'), portrait: NAVIGATOR_PORTRAIT },
  ],
};

export const EPILOGUE: EpilogueData = {
  name: t('story.name.navigator'),
  portrait: NAVIGATOR_PORTRAIT,
  mood: 'serious',
  text: t('story.defeat'),
};

// 僚机无线电会在战斗中随机出现，不会暂停游戏。
// 星羽是无人僚机的智能驾驶人格。通讯形象、声音和衣着都由她自行选择。
export const ASSAULT: CompanionData = {
  name: t('story.name.assault'),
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
    serious: lines('story.legacy.assault.serious'),
    smile: lines('story.legacy.assault.smile'),
    neutral: lines('story.legacy.assault.neutral'),
    battle: lines('story.legacy.assault.battle'),
    kill: lines('story.legacy.assault.kill'),
    playerHit: lines('story.legacy.assault.playerHit'),
  },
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
  0: lines('story.taunts.0'),
  1: lines('story.taunts.1'),
  2: lines('story.taunts.2'),
  3: lines('story.taunts.3'),
  4: lines('story.taunts.4'),
  5: lines('story.taunts.5'),
};

// 僚机针对当前首领的专属台词：仅在该 Boss 战内按 kind 索引抽取，
// 与 BOSS_TAUNTS 同结构。这样提及具体首领的台词不会泄露到前期普通战斗。
export const COMPANION_BOSS_LINES: Record<number, string[]> = {
  0: lines('story.legacy.boss.0'),
  1: lines('story.legacy.boss.1'),
  2: lines('story.legacy.boss.2'),
  3: lines('story.legacy.boss.3'),
  4: lines('story.legacy.boss.4'),
  5: lines('story.legacy.boss.5'),
};

// The active Assault preset has its own lines. Keep the legacy exports separate.
const COMPANION_SWEET_LINES: CompanionLines = {
  serious: lines('story.assault.serious'),
  smile: lines('story.assault.smile'),
  neutral: lines('story.assault.neutral'),
  battle: lines('story.assault.battle'),
  kill: lines('story.assault.kill'),
  playerHit: lines('story.assault.playerHit'),
};

const COMPANION_SWEET_BOSS_LINES: Record<number, string[]> = {
  0: lines('story.assault.boss.0'),
  1: lines('story.assault.boss.1'),
  2: lines('story.assault.boss.2'),
  3: lines('story.assault.boss.3'),
  4: lines('story.assault.boss.4'),
  5: lines('story.assault.boss.5'),
};

const COMPANION_REPAIR_LINES: CompanionLines = {
  serious: lines('story.repair.serious'),
  neutral: lines('story.repair.neutral'),
  smile: lines('story.repair.smile'),
  battle: lines('story.repair.battle'),
  kill: lines('story.repair.kill'),
  playerHit: lines('story.repair.playerHit'),
  modeSwitch: lines('story.repair.modeSwitch'),
  repair: lines('story.repair.repair'),
};

const COMPANION_REPAIR_BOSS_LINES: Record<number, string[]> = {
  0: lines('story.repair.boss.0'),
  1: lines('story.repair.boss.1'),
  2: lines('story.repair.boss.2'),
  3: lines('story.repair.boss.3'),
  4: lines('story.repair.boss.4'),
  5: lines('story.repair.boss.5'),
};

const COMPANION_SALVAGE_LINES: CompanionLines = {
  serious: lines('story.salvage.serious'),
  neutral: lines('story.salvage.neutral'),
  smile: lines('story.salvage.smile'),
  battle: lines('story.salvage.battle'),
  kill: lines('story.salvage.kill'),
  playerHit: lines('story.salvage.playerHit'),
  modeSwitch: lines('story.salvage.modeSwitch'),
  salvage: lines('story.salvage.salvage'),
};

const COMPANION_SALVAGE_BOSS_LINES: Record<number, string[]> = {
  0: lines('story.salvage.boss.0'),
  1: lines('story.salvage.boss.1'),
  2: lines('story.salvage.boss.2'),
  3: lines('story.salvage.boss.3'),
  4: lines('story.salvage.boss.4'),
  5: lines('story.salvage.boss.5'),
};

interface CompanionVoicePack {
  name: string;
  portrait: PortraitMap;
  color: number;
  lines: CompanionLines;
  bossLines: Record<number, string[]>;
}

export const COMPANION_VOICE_PACKS: Record<CompanionMode, CompanionVoicePack> = {
  assault: {
    name: t('story.name.assault'),
    portrait: PRESET_ASSAULT_PORTRAIT,
    color: 0xff70d8,
    lines: {
      ...COMPANION_SWEET_LINES,
      modeSwitch: [
        getCompanionModePresentation('assault').switchLine,
        ...lines('story.assault.switchExtras'),
      ],
    },
    bossLines: COMPANION_SWEET_BOSS_LINES,
  },
  repair: {
    name: t('story.name.repair'),
    portrait: PRESET_REPAIR_PORTRAIT,
    color: 0x87ffd0,
    lines: {
      ...COMPANION_REPAIR_LINES,
      modeSwitch: [
        getCompanionModePresentation('repair').switchLine,
        ...lines('story.repair.switchExtras'),
      ],
    },
    bossLines: COMPANION_REPAIR_BOSS_LINES,
  },
  salvage: {
    name: t('story.name.salvage'),
    portrait: PRESET_SALVAGE_PORTRAIT,
    color: 0xffa540,
    lines: {
      ...COMPANION_SALVAGE_LINES,
      modeSwitch: [
        getCompanionModePresentation('salvage').switchLine,
        ...lines('story.salvage.switchExtras'),
      ],
    },
    bossLines: COMPANION_SALVAGE_BOSS_LINES,
  },
};

export function getCompanionVoicePack(mode: CompanionMode): CompanionVoicePack {
  return COMPANION_VOICE_PACKS[mode];
}

export function getPrologue(): PrologueData {
  return PROLOGUE;
}

export function getEpilogue(): EpilogueData {
  return EPILOGUE;
}

const FINAL_REPLY: Record<CompanionMode, string> = {
  assault: t('story.ending.assault'),
  repair: t('story.ending.repair'),
  salvage: t('story.ending.salvage'),
};

export function getEnding(mode: CompanionMode = 'assault'): PrologueData {
  const wing = getCompanionVoicePack(mode);
  return {
    name: t('story.name.navigator'),
    portrait: NAVIGATOR_PORTRAIT,
    mood: 'serious',
    text: t('story.ending.sign'),
    beats: [
      { name: t('story.name.navigator'), mood: 'smile', text: t('story.ending.list') },
      { name: wing.name, portrait: wing.portrait, mood: 'smile', text: FINAL_REPLY[mode] },
      {
        name: t('story.name.nova'),
        mood: 'smile',
        text: t('story.ending.welcome'),
        portrait: {
          neutral: '/avatars/nova-neutral.webp',
          smile: '/avatars/nova-smile.webp',
          serious: '/avatars/nova-serious.webp',
          battle: '/avatars/nova-battle.webp',
        },
      },
    ],
  };
}

export const ENDING = getEnding();

export const NOVA_WELCOME_BACK = t('story.return.nova');

export const RETURN_COMMS: Partial<Record<number, ChapterComm>> = {
  1: {
    speaker: 'companion',
    mood: 'smile',
    text: t('story.return.wave1.assault'),
    byMode: {
      repair: t('story.return.wave1.repair'),
      salvage: t('story.return.wave1.salvage'),
    },
  },
  2: { speaker: 'navigator', mood: 'smile', text: t('story.return.wave2.navigator') },
  4: {
    speaker: 'companion',
    mood: 'neutral',
    text: t('story.return.wave4.assault'),
    byMode: {
      repair: t('story.return.wave4.repair'),
      salvage: t('story.return.wave4.salvage'),
    },
  },
};

// 波次通讯不会暂停战斗。短句会逐步交代六位首领、航标和母巢的关系。
// 其中 18 / 23 / 27 三波补充了背景起因线：土星环背面超光速试飞折出迷你黑洞，
// 外星民宿的游客顺着裂缝漂了过来，母巢把它们与失联航标收在一起。三条线在长局里交织展开。
// 注意：此字典没有 seen 标记，剧情模式下每次开局都会按波次重播，背景故事因此反复渗透。
export const CHAPTER_COMMS: Record<number, ChapterComm> = {
  1: {
    speaker: 'companion',
    mood: 'smile',
    text: t('story.wave1.assault'),
    byMode: {
      repair: t('story.wave1.repair'),
      salvage: t('story.wave1.salvage'),
    },
  },
  2: { speaker: 'navigator', mood: 'neutral', text: t('story.wave2.navigator') },
  3: { speaker: 'navigator', mood: 'serious', text: t('story.wave3.navigator') },
  4: {
    speaker: 'companion',
    mood: 'neutral',
    text: t('story.wave4.assault'),
    byMode: {
      repair: t('story.wave4.repair'),
      salvage: t('story.wave4.salvage'),
    },
  },
  6: {
    speaker: 'companion',
    mood: 'neutral',
    text: t('story.wave6.assault'),
    byMode: {
      repair: t('story.wave6.repair'),
      salvage: t('story.wave6.salvage'),
    },
  },
  7: { speaker: 'navigator', mood: 'serious', text: t('story.wave7.navigator') },
  8: { speaker: 'navigator', mood: 'serious', text: t('story.wave8.navigator') },
  9: {
    speaker: 'companion',
    mood: 'smile',
    text: t('story.wave9.assault'),
    byMode: {
      repair: t('story.wave9.repair'),
      salvage: t('story.wave9.salvage'),
    },
  },
  11: {
    speaker: 'companion',
    mood: 'serious',
    text: t('story.wave11.assault'),
    byMode: {
      repair: t('story.wave11.repair'),
      salvage: t('story.wave11.salvage'),
    },
  },
  12: { speaker: 'navigator', mood: 'neutral', text: t('story.wave12.navigator') },
  13: {
    speaker: 'companion',
    mood: 'neutral',
    text: t('story.wave13.assault'),
    byMode: {
      repair: t('story.wave13.repair'),
      salvage: t('story.wave13.salvage'),
    },
  },
  14: { speaker: 'navigator', mood: 'serious', text: t('story.wave14.navigator') },
  16: { speaker: 'navigator', mood: 'battle', text: t('story.wave16.navigator') },
  17: {
    speaker: 'companion',
    mood: 'neutral',
    text: t('story.wave17.assault'),
    byMode: {
      repair: t('story.wave17.repair'),
      salvage: t('story.wave17.salvage'),
    },
  },
  18: { speaker: 'navigator', mood: 'serious', text: t('story.wave18.navigator') },
  19: { speaker: 'navigator', mood: 'serious', text: t('story.wave19.navigator') },
  21: {
    speaker: 'companion',
    mood: 'smile',
    text: t('story.wave21.assault'),
    byMode: {
      repair: t('story.wave21.repair'),
      salvage: t('story.wave21.salvage'),
    },
  },
  22: { speaker: 'navigator', mood: 'battle', text: t('story.wave22.navigator') },
  23: {
    speaker: 'companion',
    mood: 'neutral',
    text: t('story.wave23.assault'),
    byMode: {
      repair: t('story.wave23.repair'),
      salvage: t('story.wave23.salvage'),
    },
  },
  24: {
    speaker: 'companion',
    mood: 'serious',
    text: t('story.wave24.assault'),
    byMode: {
      repair: t('story.wave24.repair'),
      salvage: t('story.wave24.salvage'),
    },
  },
  26: { speaker: 'navigator', mood: 'battle', text: t('story.wave26.navigator') },
  27: { speaker: 'navigator', mood: 'battle', text: t('story.wave27.navigator') },
  28: {
    speaker: 'companion',
    mood: 'smile',
    text: t('story.wave28.assault'),
    byMode: {
      repair: t('story.wave28.repair'),
      salvage: t('story.wave28.salvage'),
    },
  },
};
