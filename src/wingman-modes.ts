import type { WingmanMode } from './types/settings.js';

export interface WingmanModeSpec {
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

export const WINGMAN_MODE_ORDER: WingmanMode[] = ['assault', 'repair', 'salvage'];

export const WINGMAN_MODE_SPECS: Record<WingmanMode, WingmanModeSpec> = {
  assault: {
    label: '强袭',
    persona: '星羽',
    callsign: '强袭化身',
    color: 0xff70d8,
    accent: 0x62eaff,
    formation: [16, 2.5, -12],
    fireCooldown: 0.15,
    damage: 4.4,
    bulletSpeed: 544,
    attacks: true,
    description: '仅剧情模式 · 元气甜妹 · 双联火力与导弹协同',
    switchLine: '星羽强袭上线！前面的交给我们一起拿下。',
    portrait: '/story/wingman-smile-v4.webp',
  },
  repair: {
    label: '修复',
    persona: '月澜',
    callsign: '修复化身',
    color: 0x87ffd0,
    accent: 0xe8fff8,
    formation: [-14, 4, -14],
    fireCooldown: 0.36,
    damage: 2.8,
    bulletSpeed: 450,
    attacks: false,
    description: '仅剧情模式 · 温柔腹黑大姐姐 · 专职修复结构并加速护盾恢复',
    switchLine: '月澜接管修复阵列。放心，我会尽量赶在你把机体拆完前修好。',
    portrait: '/story/wingman-repair-smile-v1.webp',
  },
  salvage: {
    label: '回收',
    persona: '露可',
    callsign: '回收化身',
    color: 0xffa540,
    accent: 0xff6a57,
    // Same forward escort geometry as the other incarnations, mirrored to the
    // player's right so the large salvage silhouette stays safely in view.
    formation: [14, 3, -14],
    fireCooldown: 0.3,
    damage: 3.1,
    bulletSpeed: 470,
    attacks: false,
    description: '仅剧情模式 · 全场召回补给 · 火力科技权重提升至 35%',
    switchLine: '露可。回收。磁场展开。',
    portrait: '/story/wingman-salvage-smile-v2.webp',
  },
};

export function isWingmanMode(value: unknown): value is WingmanMode {
  return typeof value === 'string' && WINGMAN_MODE_ORDER.includes(value as WingmanMode);
}

export function nextWingmanMode(mode: WingmanMode): WingmanMode {
  const index = WINGMAN_MODE_ORDER.indexOf(mode);
  return WINGMAN_MODE_ORDER[(index + 1) % WINGMAN_MODE_ORDER.length];
}
