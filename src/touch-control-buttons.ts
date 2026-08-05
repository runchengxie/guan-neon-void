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
  { act: 'boost', label: '推进', code: { key: 'ShiftLeft' } },
];

export const TAP_BUTTONS: TouchButtonDef[] = [
  { act: 'dash', label: '闪避', code: { key: 'Space' }, cd: ['dashCd', 'dashCdMax'] },
  { act: 'flare', label: '热诱', code: { key: 'KeyC' }, cd: ['flareCd', 'flareCdMax'] },
  { act: 'nova', label: '新星', code: { key: 'KeyR' }, cd: ['novaCd', 'novaCdMax'] },
  { act: 'strike', label: '合击', code: { key: 'KeyQ' } },
];
