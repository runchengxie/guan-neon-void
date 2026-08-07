import type { CompanionMode } from './types/settings.js';

export interface CompanionModeSpec {
  label: string;
  persona: string;
  callsign: string;
  color: number;
  accent: number;
  formation: readonly [number, number, number];
  fireCooldown: number;
  damage: number;
  bulletSpeed: number;
  attacks: boolean;
  description: string;
  switchLine: string;
  portrait: string;
}

export const COMPANION_MODE_ORDER: CompanionMode[] = ['assault', 'repair', 'salvage'];

export const COMPANION_MODE_SPECS: Record<CompanionMode, CompanionModeSpec> = {
  assault: {
    label: '强袭',
    persona: '星羽',
    callsign: '羽型强袭预设',
    color: 0xff70d8,
    accent: 0x62eaff,
    formation: [16, 2.5, -12],
    fireCooldown: 0.15,
    damage: 4.4,
    bulletSpeed: 544,
    attacks: true,
    description: '仅剧情模式 · 元气甜妹 · 双联火力与导弹协同',
    switchLine: '星羽强袭上线！前面的交给我们一起拿下。',
    portrait: '/avatars/companion-preset-assault-smile-v2.webp',
  },
  repair: {
    label: '修复',
    persona: '星语',
    callsign: '语型修复预设',
    color: 0x87ffd0,
    accent: 0xe8fff8,
    formation: [-14, 4, -14],
    fireCooldown: 0.36,
    damage: 2.8,
    bulletSpeed: 450,
    attacks: false,
    description: '仅剧情模式 · 温柔腹黑大姐姐 · 专职修复结构、加速护盾恢复，并在场时提升玩家护盾上限（护盾染紫）',
    switchLine: '星语接管修复阵列。放心，我会尽量赶在你把机体拆完前修好。',
    portrait: '/avatars/companion-preset-repair-smile-v3.webp',
  },
  salvage: {
    label: '回收',
    persona: '星雨',
    callsign: '雨型回收预设',
    color: 0xffa540,
    accent: 0xff6a57,
    // Same forward escort geometry as the other presets, mirrored to the
    // player's right so the large salvage silhouette stays safely in view.
    formation: [14, 3, -14],
    fireCooldown: 0.3,
    damage: 3.1,
    bulletSpeed: 470,
    attacks: false,
    description: '仅剧情模式 · 全场召回补给 · 火力科技权重提升至 35%',
    switchLine: '星雨。回收。磁场展开。',
    portrait: '/avatars/companion-preset-salvage-smile-v3.webp',
  },
};

export function isCompanionMode(value: unknown): value is CompanionMode {
  return typeof value === 'string' && COMPANION_MODE_ORDER.includes(value as CompanionMode);
}

export function nextCompanionMode(mode: CompanionMode): CompanionMode {
  const index = COMPANION_MODE_ORDER.indexOf(mode);
  return COMPANION_MODE_ORDER[(index + 1) % COMPANION_MODE_ORDER.length];
}
