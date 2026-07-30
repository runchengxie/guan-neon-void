import { COMPANION_MODE_SPECS } from './companion-modes.js';
import type { CompanionMode } from './types/settings.js';

export type CompanionIdentityConcept = 'incarnations' | 'presets';

export interface CompanionModePresentation {
  modeLabel: string;
  optionLabel: string;
  persona: string;
  callsign: string;
  nameplate: string;
  description: string;
  switchLine: string;
  portrait: string;
}

export const COMPANION_IDENTITY_DEFAULT: CompanionIdentityConcept = 'presets';

const PRESET_PRESENTATIONS: Record<CompanionMode, CompanionModePresentation> = {
  assault: {
    modeLabel: '强袭',
    optionLabel: '羽·强袭',
    persona: '星羽',
    callsign: '羽型强袭预设',
    nameplate: 'XINGYU · 星羽〔强袭〕',
    description: '同一 XINGYU · 元气少女预设 · 双联火力与导弹协同',
    switchLine: '羽型参数加载完成。还是我，舰长！这次换我把前面清空！',
    portrait: '/avatars/companion-preset-assault-smile-v2.webp',
  },
  repair: {
    modeLabel: '修复',
    optionLabel: '语·修复',
    persona: '星语',
    callsign: '语型修复预设',
    nameplate: 'XINGYU · 星语〔修复〕',
    description: '同一 XINGYU · 温柔腹黑大姐姐预设 · 修复结构并加速护盾恢复',
    switchLine: '语型参数同步。还是我，只是现在比较有耐心。先让我看看你又弄坏了哪里。',
    portrait: '/avatars/companion-preset-repair-smile-v3.webp',
  },
  salvage: {
    modeLabel: '回收',
    optionLabel: '雨·回收',
    persona: '星雨',
    callsign: '雨型回收预设',
    nameplate: 'XINGYU · 星雨〔回收〕',
    description: '同一 XINGYU · 无口冷淡预设 · 全场召回补给并提高火力科技权重',
    switchLine: '雨型。加载完毕。还是我。回收。',
    portrait: '/avatars/companion-preset-salvage-smile-v3.webp',
  },
};

export function normalizeCompanionIdentity(value: unknown): CompanionIdentityConcept {
  return value === 'incarnations' ? 'incarnations' : COMPANION_IDENTITY_DEFAULT;
}

export function companionIdentityFromRuntime(
  runtime?: { companionIdentity?: CompanionIdentityConcept } | null,
): CompanionIdentityConcept {
  return normalizeCompanionIdentity(runtime?.companionIdentity);
}

export function getCompanionModePresentation(
  mode: CompanionMode,
  identity: CompanionIdentityConcept = COMPANION_IDENTITY_DEFAULT,
): CompanionModePresentation {
  if (identity === 'presets') return PRESET_PRESENTATIONS[mode];
  const spec = COMPANION_MODE_SPECS[mode];
  return {
    modeLabel: spec.label,
    optionLabel: spec.label,
    persona: spec.persona,
    callsign: spec.callsign,
    nameplate: `${spec.callsign} · ${spec.persona}`,
    description: spec.description,
    switchLine: spec.switchLine,
    portrait: spec.portrait,
  };
}

export function presentCompanionText(
  text: string,
  identity: CompanionIdentityConcept = COMPANION_IDENTITY_DEFAULT,
): string {
  if (identity !== 'presets') return text;
  return text
    .replaceAll('强袭化身', '羽型强袭预设')
    .replaceAll('修复化身', '语型修复预设')
    .replaceAll('回收化身', '雨型回收预设')
    .replaceAll('月澜', '星语')
    .replaceAll('露可', '星雨')
    .replaceAll('战术化身', '性格预设');
}

export function companionConceptLabel(identity: CompanionIdentityConcept): string {
  return identity === 'presets' ? 'XINGYU 预设' : 'AI 战术化身';
}

export function companionSwitchStatus(
  mode: CompanionMode,
  identity: CompanionIdentityConcept,
): string {
  const presentation = getCompanionModePresentation(mode, identity);
  return identity === 'presets'
    ? `XINGYU // ${presentation.persona}·${presentation.modeLabel}预设加载`
    : `${presentation.persona} · ${presentation.modeLabel}化身就位`;
}

export function companionSpawnStatus(
  mode: CompanionMode,
  identity: CompanionIdentityConcept,
): string {
  const presentation = getCompanionModePresentation(mode, identity);
  return identity === 'presets'
    ? `XINGYU 在线 · ${presentation.persona}·${presentation.modeLabel}预设`
    : `${presentation.persona}已就位 · ${presentation.modeLabel}化身`;
}
