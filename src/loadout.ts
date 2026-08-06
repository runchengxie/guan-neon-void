// 装配预设（Loadout）的持久化与裁剪。
//
// 设计取舍：
// - 向后兼容 neonvoid.cfg 的 ship/skin（旧版只存这两项），被动改装作为扩展字段写回 cfg。
// - 预设列表单独存 neonvoid.loadouts，与「当前选用」(cfg) 解耦：cfg 永远记录当前生效装配，
//   预设列表是可复用的存档槽。
// - 所有外部输入（JSON.parse 结果、玩家拖动滑块）都经 clampPassive / normalizeLoadouts 裁剪，
//   保证写入 disk 的永远是合法范围，避免脏数据把玩家数值撑爆。

import type { Loadout, LoadoutPassive } from './types/loadout.js';
import { clamp } from './utils.js';

export const CFG_KEY = 'neonvoid.cfg';
export const LOADOUT_KEY = 'neonvoid.loadouts';

export const PASSIVE_HULL_MIN = 0;
export const PASSIVE_HULL_MAX = 300;
export const PASSIVE_SHIELD_MIN = 0;
export const PASSIVE_SHIELD_MAX = 150;
export const PASSIVE_FIREPOWER_MIN = -0.1;
export const PASSIVE_FIREPOWER_MAX = 0.25;
export const PASSIVE_ENGINE_MIN = -0.1;
export const PASSIVE_ENGINE_MAX = 0.2;

export const DEFAULT_PASSIVE: LoadoutPassive = {
  hull: 0,
  shield: 0,
  firepower: 0,
  engine: 0,
};

// 把任意输入裁成合法 LoadoutPassive。非法/缺失字段回退 0；数值越界裁剪到范围。
export function clampPassive(raw: unknown): LoadoutPassive {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PASSIVE };
  const p = raw as Record<string, unknown>;
  const num = (v: unknown, fallback: number): number => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  return {
    hull: clamp(num(p.hull, 0), PASSIVE_HULL_MIN, PASSIVE_HULL_MAX),
    shield: clamp(num(p.shield, 0), PASSIVE_SHIELD_MIN, PASSIVE_SHIELD_MAX),
    firepower: clamp(num(p.firepower, 0), PASSIVE_FIREPOWER_MIN, PASSIVE_FIREPOWER_MAX),
    engine: clamp(num(p.engine, 0), PASSIVE_ENGINE_MIN, PASSIVE_ENGINE_MAX),
  };
}

// 校验整段预设列表：剔除非对象项、补全 id/name、裁剪 passive。空/非数组返回 []。
export function normalizeLoadouts(raw: unknown): Loadout[] {
  if (!Array.isArray(raw)) return [];
  const out: Loadout[] = [];
  raw.forEach((item, i) => {
    if (!item || typeof item !== 'object') return;
    const o = item as Record<string, unknown>;
    out.push({
      id: typeof o.id === 'string' && o.id ? o.id : `lo-${i + 1}`,
      name: typeof o.name === 'string' && o.name ? o.name : '预设',
      ship: typeof o.ship === 'string' ? o.ship : 'interceptor',
      skin: typeof o.skin === 'string' ? o.skin : 'cyan',
      passive: clampPassive(o.passive),
    });
  });
  return out;
}

export function loadLoadouts(storage: Storage): Loadout[] {
  try {
    return normalizeLoadouts(JSON.parse(storage.getItem(LOADOUT_KEY) || '[]'));
  } catch {
    return [];
  }
}

export function saveLoadouts(storage: Storage, list: Loadout[]): void {
  try {
    storage.setItem(LOADOUT_KEY, JSON.stringify(list));
  } catch {
    /* 隐私模式 / 配额满：静默降级，不影响本局游戏 */
  }
}

// 从 neonvoid.cfg 读取「当前选用」装配（含兼容旧版只存 ship/skin 的情况）。
export function readActiveLoadout(storage: Storage): Loadout {
  try {
    const cfg = JSON.parse(storage.getItem(CFG_KEY) || '{}') as Record<string, unknown>;
    return {
      id: 'active',
      name: '当前装配',
      ship: typeof cfg.ship === 'string' ? cfg.ship : 'interceptor',
      skin: typeof cfg.skin === 'string' ? cfg.skin : 'cyan',
      passive: clampPassive(cfg.passive),
    };
  } catch {
    return { id: 'active', name: '当前装配', ship: 'interceptor', skin: 'cyan', passive: { ...DEFAULT_PASSIVE } };
  }
}

// 把当前装配写回 cfg（保留 cfg 其它字段，仅覆盖 ship/skin/passive）。
export function writeActiveLoadout(storage: Storage, lo: Loadout): void {
  let cfg: Record<string, unknown> = {};
  try {
    cfg = JSON.parse(storage.getItem(CFG_KEY) || '{}') as Record<string, unknown>;
  } catch {
    cfg = {};
  }
  cfg.ship = lo.ship;
  cfg.skin = lo.skin;
  cfg.passive = lo.passive;
  try {
    storage.setItem(CFG_KEY, JSON.stringify(cfg));
  } catch {
    /* 静默降级 */
  }
}

// 生成一个不依赖时间的稳定 id（优先 crypto.randomUUID，回退到随机串）。
export function newLoadoutId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return `lo-${c.randomUUID().slice(0, 8)}`;
  return `lo-${Math.random().toString(36).slice(2, 10)}`;
}
