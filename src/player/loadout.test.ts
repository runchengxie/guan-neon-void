import { describe, expect, it } from 'vitest';
import {
  clampPassive,
  DEFAULT_PASSIVE,
  loadLoadouts,
  newLoadoutId,
  normalizeLoadouts,
  readActiveLoadout,
  saveLoadouts,
  writeActiveLoadout,
} from './loadout.js';

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k: string) => (m.has(k) ? (m.get(k) as string) : null),
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => {
      m.delete(k);
    },
    setItem: (k: string, v: string) => {
      m.set(k, String(v));
    },
  } as Storage;
}

describe('clampPassive', () => {
  it('回退到全 0 默认值（非法/缺失输入）', () => {
    expect(clampPassive(null)).toEqual(DEFAULT_PASSIVE);
    expect(clampPassive(undefined)).toEqual(DEFAULT_PASSIVE);
    expect(clampPassive('nope')).toEqual(DEFAULT_PASSIVE);
    expect(clampPassive({})).toEqual(DEFAULT_PASSIVE);
  });

  it('裁剪到合法范围', () => {
    expect(clampPassive({ hull: 9999, shield: -50, firepower: 5, engine: -9 })).toEqual({
      hull: 300,
      shield: 0,
      firepower: 0.25,
      engine: -0.1,
    });
  });

  it('保留范围内的合法值', () => {
    expect(clampPassive({ hull: 120, shield: 40, firepower: 0.1, engine: 0.05 })).toEqual({
      hull: 120,
      shield: 40,
      firepower: 0.1,
      engine: 0.05,
    });
  });

  it('非数值字段回退 0 而非 NaN', () => {
    const p = clampPassive({ hull: 'x', firepower: NaN });
    expect(Number.isFinite(p.hull)).toBe(true);
    expect(p.hull).toBe(0);
    expect(p.firepower).toBe(0);
  });
});

describe('normalizeLoadouts', () => {
  it('非数组返回空列表', () => {
    expect(normalizeLoadouts(null)).toEqual([]);
    expect(normalizeLoadouts('[]')).toEqual([]);
    expect(normalizeLoadouts(42)).toEqual([]);
  });

  it('剔除非对象项并补全 id/name、裁剪 passive', () => {
    const out = normalizeLoadouts([
      { id: 'a', name: '甲', ship: 'striker', skin: 'cyan', passive: { hull: 999 } },
      null,
      'junk',
      { ship: 'phantom' },
    ]);
    expect(out).toHaveLength(2); // 两项非对象被剔除
    expect(out[0]).toMatchObject({ id: 'a', name: '甲', ship: 'striker', skin: 'cyan' });
    expect(out[0].passive.hull).toBe(300); // 裁剪
    expect(out[1].id).toMatch(/^lo-/); // 缺失 id 自动补
    expect(out[1].name).toBe('预设');
    expect(out[1].ship).toBe('phantom');
    expect(out[1].skin).toBe('cyan');
    expect(out[1].passive).toEqual(DEFAULT_PASSIVE);
  });
});

describe('loadout 持久化往返', () => {
  it('save→load 保持预设内容', () => {
    const s = fakeStorage();
    const list = [
      { id: 'a', name: '甲', ship: 'striker', skin: 'amber', passive: { hull: 50, shield: 20, firepower: 0.1, engine: 0 } },
    ];
    saveLoadouts(s, list);
    const back = loadLoadouts(s);
    expect(back).toEqual(list);
  });

  it('损坏的 JSON 安全降级为空列表', () => {
    const s = fakeStorage();
    s.setItem('neonvoid.loadouts', '{bad json');
    expect(loadLoadouts(s)).toEqual([]);
  });

  it('newLoadoutId 生成稳定前缀', () => {
    expect(newLoadoutId().startsWith('lo-')).toBe(true);
  });
});

describe('readActiveLoadout 向后兼容', () => {
  it('旧版 cfg 只有 ship/skin 时 passive 全 0', () => {
    const s = fakeStorage();
    s.setItem('neonvoid.cfg', JSON.stringify({ ship: 'phantom', skin: 'amber' }));
    const lo = readActiveLoadout(s);
    expect(lo.ship).toBe('phantom');
    expect(lo.skin).toBe('amber');
    expect(lo.passive).toEqual(DEFAULT_PASSIVE);
  });

  it('新版 cfg 含 passive 时原样读取', () => {
    const s = fakeStorage();
    s.setItem('neonvoid.cfg', JSON.stringify({ ship: 'striker', skin: 'cyan', passive: { hull: 100, shield: 30, firepower: 0.1, engine: 0.05 } }));
    const lo = readActiveLoadout(s);
    expect(lo.passive).toEqual({ hull: 100, shield: 30, firepower: 0.1, engine: 0.05 });
  });

  it('损坏 cfg 降级到默认 interceptor/cyan', () => {
    const s = fakeStorage();
    s.setItem('neonvoid.cfg', 'not json');
    const lo = readActiveLoadout(s);
    expect(lo.ship).toBe('interceptor');
    expect(lo.skin).toBe('cyan');
  });
});

describe('writeActiveLoadout 合并写回', () => {
  it('保留 cfg 其它字段，仅覆盖 ship/skin/passive', () => {
    const s = fakeStorage();
    s.setItem('neonvoid.cfg', JSON.stringify({ ship: 'interceptor', skin: 'cyan', quality: 'ultra' }));
    writeActiveLoadout(s, {
      id: 'active',
      name: '当前装配',
      ship: 'phantom',
      skin: 'amber',
      passive: { hull: 60, shield: 10, firepower: 0, engine: 0.1 },
    });
    const cfg = JSON.parse(s.getItem('neonvoid.cfg')!);
    expect(cfg.quality).toBe('ultra'); // 保留
    expect(cfg.ship).toBe('phantom');
    expect(cfg.skin).toBe('amber');
    expect(cfg.passive).toEqual({ hull: 60, shield: 10, firepower: 0, engine: 0.1 });
  });
});
