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
  description: string;
  switchLine: string;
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
    description: '元气甜妹 · 双联火力与导弹协同',
    switchLine: '星羽强袭上线！前面的交给我们一起拿下。',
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
    description: '温柔姐姐 · 自动修复护盾与少量结构',
    switchLine: '月澜接管修复阵列。慢一点也没关系，我会照看好你。',
  },
  salvage: {
    label: '回收',
    persona: '露可',
    callsign: '回收化身',
    color: 0xffa540,
    accent: 0xff6a57,
    formation: [18, -1.5, 10],
    fireCooldown: 0.3,
    damage: 3.1,
    bulletSpeed: 470,
    description: '可爱毒舌 · 扩大拾取磁场并代收补给',
    switchLine: '露可接管回收臂。漏掉的东西我捡，丢人的部分你自己收。',
  },
};

export function isWingmanMode(value: unknown): value is WingmanMode {
  return typeof value === 'string' && WINGMAN_MODE_ORDER.includes(value as WingmanMode);
}
