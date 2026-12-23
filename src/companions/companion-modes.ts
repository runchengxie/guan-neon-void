import { t } from '../i18n.js';
import type { CompanionMode } from '../types/settings.js';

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
    label: t('crew.assault.modeLabel'),
    persona: t('crew.assault.persona'),
    callsign: t('crew.assault.callsign'),
    color: 0xff70d8,
    accent: 0x62eaff,
    formation: [16, 2.5, -12],
    fireCooldown: 0.15,
    damage: 4.4,
    bulletSpeed: 544,
    attacks: true,
    description: t('crew.assault.modeDescription'),
    switchLine: t('crew.assault.modeSwitch'),
    portrait: '/avatars/companion-preset-assault-smile-v2.webp',
  },
  repair: {
    label: t('crew.repair.modeLabel'),
    persona: t('crew.repair.persona'),
    callsign: t('crew.repair.callsign'),
    color: 0x87ffd0,
    accent: 0xe8fff8,
    formation: [-14, 4, -14],
    fireCooldown: 0.36,
    damage: 2.8,
    bulletSpeed: 450,
    attacks: false,
    description: t('crew.repair.modeDescription'),
    switchLine: t('crew.repair.modeSwitch'),
    portrait: '/avatars/companion-preset-repair-smile-v3.webp',
  },
  salvage: {
    label: t('crew.salvage.modeLabel'),
    persona: t('crew.salvage.persona'),
    callsign: t('crew.salvage.callsign'),
    color: 0xffa540,
    accent: 0xff6a57,
    // Same forward escort geometry as the other presets, mirrored to the
    // player's right so the large salvage silhouette stays safely in view.
    formation: [14, 3, -14],
    fireCooldown: 0.3,
    damage: 3.1,
    bulletSpeed: 470,
    attacks: false,
    description: t('crew.salvage.modeDescription'),
    switchLine: t('crew.salvage.modeSwitch'),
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
