import { t } from '../i18n.js';
import type { CompanionMode } from '../types/settings.js';

interface CompanionModePresentation {
  modeLabel: string;
  optionLabel: string;
  persona: string;
  callsign: string;
  nameplate: string;
  description: string;
  switchLine: string;
  portrait: string;
}

const PRESET_PRESENTATIONS: Record<CompanionMode, CompanionModePresentation> = {
  assault: {
    modeLabel: t('crew.assault.modeLabel'),
    optionLabel: t('crew.assault.optionLabel'),
    persona: t('crew.assault.persona'),
    callsign: t('crew.assault.callsign'),
    nameplate: t('crew.assault.nameplate'),
    description: t('crew.assault.description'),
    switchLine: t('crew.assault.switchLine'),
    portrait: '/avatars/companion-preset-assault-smile-v2.webp',
  },
  repair: {
    modeLabel: t('crew.repair.modeLabel'),
    optionLabel: t('crew.repair.optionLabel'),
    persona: t('crew.repair.persona'),
    callsign: t('crew.repair.callsign'),
    nameplate: t('crew.repair.nameplate'),
    description: t('crew.repair.description'),
    switchLine: t('crew.repair.switchLine'),
    portrait: '/avatars/companion-preset-repair-smile-v3.webp',
  },
  salvage: {
    modeLabel: t('crew.salvage.modeLabel'),
    optionLabel: t('crew.salvage.optionLabel'),
    persona: t('crew.salvage.persona'),
    callsign: t('crew.salvage.callsign'),
    nameplate: t('crew.salvage.nameplate'),
    description: t('crew.salvage.description'),
    switchLine: t('crew.salvage.switchLine'),
    portrait: '/avatars/companion-preset-salvage-smile-v3.webp',
  },
};

export function getCompanionModePresentation(mode: CompanionMode): CompanionModePresentation {
  return PRESET_PRESENTATIONS[mode];
}

export function companionConceptLabel(): string {
  return t('crew.presets');
}

export function companionSwitchStatus(mode: CompanionMode): string {
  const presentation = getCompanionModePresentation(mode);
  return t('crew.loaded', { name: presentation.persona, mode: presentation.modeLabel });
}

export function companionSpawnStatus(mode: CompanionMode): string {
  const presentation = getCompanionModePresentation(mode);
  return t('crew.online', { name: presentation.persona, mode: presentation.modeLabel });
}