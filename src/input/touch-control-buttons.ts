import { t } from '../i18n.js';
export interface ButtonCode {
  key?: string;
  btn?: number;
}

export type CdKey = 'dashCd' | 'dashCdMax' | 'novaCd' | 'novaCdMax' | 'flareCd' | 'flareCdMax';

export interface TouchButtonDef {
  act: string;
  label: string;
  code: ButtonCode;
  cd?: [CdKey, CdKey];
}

export const HOLD_BUTTONS: TouchButtonDef[] = [
  { act: 'boost', label: t('flight.boost'), code: { key: 'ShiftLeft' } },
];

export const TAP_BUTTONS: TouchButtonDef[] = [
  { act: 'dash', label: t('flight.dodge'), code: { key: 'Space' }, cd: ['dashCd', 'dashCdMax'] },
  { act: 'flare', label: t('flight.flare'), code: { key: 'KeyC' }, cd: ['flareCd', 'flareCdMax'] },
  { act: 'nova', label: t('flight.nova'), code: { key: 'KeyR' }, cd: ['novaCd', 'novaCdMax'] },
  { act: 'strike', label: t('flight.strike'), code: { key: 'KeyQ' } },
];
