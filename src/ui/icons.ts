// 统一描边图标集（stroke + currentColor），用于升级卡与界面。
// 用一套一致的线性语言替代原先混杂的 Unicode 符号，整体更锐利。
const PATHS: Record<string, string> = {
  dmg: '<path d="M12 3 L14 10 L21 12 L14 14 L12 21 L10 14 L3 12 L10 10 Z"/>',
  rof: '<path d="M4 8 H20 M4 12 H20 M4 16 H20"/>',
  shield: '<path d="M12 3 L19 6 V11 C19 15.5 16 18.5 12 20 C8 18.5 5 15.5 5 11 V6 Z"/>',
  hull: '<path d="M12 3 L20 7.5 V15 L12 21 L4 15 V7.5 Z"/>',
  engine: '<path d="M5 12 H13 M11 8 L17 12 L11 16"/>',
  missile: '<path d="M12 3 L14.5 9 L12 11 L9.5 9 Z M12 11 V20"/>',
  laser: '<path d="M12 3 V21 M8 6 H16 M8 18 H16"/>',
  dash: '<path d="M4 12 H11 M10 8 L16 12 L10 16"/>',
  nova: '<circle cx="12" cy="12" r="3.5"/><path d="M12 3 V6 M12 18 V21 M3 12 H6 M18 12 H21"/>',
  vamp: '<path d="M12 4 V20 M4 12 H20"/>',
  // HUD weapon bar
  pulse: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7.5" stroke-opacity="0.5"/>',
  power: '<path d="M13 2 L5 13 H11 L10 22 L19 10 H12 Z"/>',
  flare: '<path d="M12 3 V8 M12 16 V21 M3 12 H8 M16 12 H21"/><circle cx="12" cy="12" r="2.5"/>',
  aim: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.5"/><path d="M12 1 V4 M12 20 V23 M1 12 H4 M20 12 H23"/>',
  // companion upgrade track
  'w-dmg': '<path d="M12 3 L14 10 L21 12 L14 14 L12 21 L10 14 L3 12 L10 10 Z"/>',
  'w-hull': '<path d="M12 3 L20 7.5 V15 L12 21 L4 15 V7.5 Z"/>',
  'w-resp': '<path d="M12 4 a8 8 0 1 1 -5.7 2.4 M12 4 V10"/>',
  'w-rof': '<path d="M4 8 H20 M4 12 H20 M4 16 H20"/>',
  'w-repair': '<circle cx="12" cy="12" r="8"/><path d="M12 7 V17 M7 12 H17"/>',
  'w-salvage': '<path d="M5 7 C8 3 16 3 19 7 M5 17 C8 21 16 21 19 17 M8 9 V15 M16 9 V15"/>',
};

interface IconOptions {
  size?: number;
}

export function iconSvg(name: string, { size = 40 }: IconOptions = {}): string {
  const inner = PATHS[name] || PATHS.dmg;
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}
