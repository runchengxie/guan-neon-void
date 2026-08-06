// 机库（局前准备间）screen 管理器。
//
// 从主菜单进入的独立 #hangar screen：机型/涂装浏览（沿用解锁逻辑）+ 3D 实时预览
// （createHangarPreview）+ 可保存的预设装配（含被动改装）。被动改装写回 neonvoid.cfg
// 作为「当前选用」并叠加在 player.reset() 的机型基准之上；预设列表存 neonvoid.loadouts。
//
// 与旧版差异：旧 setupHangar 嵌在菜单卡片里只做机型/涂装；现在整段搬到独立 screen，
// 并接入预览与被动改装层。返回 preview / refresh / getActiveLoadout 供 main.ts 调度。

import { createHangarPreview, type HangarPreview } from './hangar-preview.js';
import {
  clampPassive,
  loadLoadouts,
  newLoadoutId,
  readActiveLoadout,
  saveLoadouts,
  writeActiveLoadout,
} from './loadout.js';
import { VARIANT_STATS } from './player.js';
import {
  isShipUnlocked,
  isSkinUnlocked,
  nextUnlock,
  shipUnlockThreshold,
  skinUnlockThreshold,
  UNLOCK_ALL,
  unlockProgress,
} from './progression.js';
import { PLAYER_VARIANTS, SKINS } from './ships.js';
import type { Loadout, LoadoutPassive } from './types/loadout.js';
import type { RuntimeContext } from './types/runtime.js';

const fmt = (n: number) => n.toLocaleString('zh-CN');

interface HangarOptions {
  documentRef?: Document;
  storage?: Storage;
  search?: string;
  getTotalScore?: () => number;
}

export interface HangarApi {
  preview: HangarPreview | null;
  refresh(): void;
  getActiveLoadout(): Loadout;
}

const PASSIVE_FIELDS: {
  key: keyof LoadoutPassive;
  min: number;
  max: number;
  step: number;
  pct: boolean;
}[] = [
  { key: 'hull', min: 0, max: 300, step: 5, pct: false },
  { key: 'shield', min: 0, max: 150, step: 5, pct: false },
  { key: 'firepower', min: -0.1, max: 0.25, step: 0.01, pct: true },
  { key: 'engine', min: -0.1, max: 0.2, step: 0.01, pct: true },
];

// oxlint-disable-next-line max-lines-per-function -- 机库装配函数，按机型/涂装/被动/预设分区初始化
export function createHangar(
  ctx: RuntimeContext,
  {
    documentRef = document,
    storage = localStorage,
    search = location.search,
    getTotalScore = (): number => 0,
  }: HangarOptions = {},
): HangarApi {
  const get = (id: string) => documentRef.getElementById(id);
  const canvas = get('hangar-canvas') as HTMLCanvasElement | null;
  const preview = canvas ? createHangarPreview(canvas) : null;

  let active: Loadout = readActiveLoadout(storage);
  let loadouts: Loadout[] = loadLoadouts(storage);

  const query = new URLSearchParams(search);
  if (query.get('ship')) active.ship = query.get('ship')!;
  if (query.get('skin')) active.skin = query.get('skin')!;

  const skinHexOf = (id: string) => SKINS.find((s) => s.id === id)?.hex ?? 0x00f6ff;

  const ensureValid = () => {
    if (!PLAYER_VARIANTS.some((v) => v.id === active.ship)) active.ship = 'interceptor';
    if (!SKINS.some((s) => s.id === active.skin)) active.skin = 'cyan';
  };

  const showShipDesc = () => {
    const variant = PLAYER_VARIANTS.find((v) => v.id === active.ship);
    if (!variant) return;
    const stats = VARIANT_STATS[variant.id];
    const p = active.passive;
    const el = get('ship-desc');
    if (el) {
      el.textContent =
        `${variant.desc} · ${variant.series} · 结构 ${Math.round(stats.hp + p.hull)} · 护盾 ${Math.round(stats.shield + p.shield)} · 速度 ${Math.round(stats.speed * (1 + p.engine) * 100)}% · 火力 ${Math.round(stats.dmg * (1 + p.firepower) * 100)}%`;
    }
    const lineEl = get('ship-lineage');
    if (lineEl) lineEl.textContent = `谱系：${variant.lineage}`;
  };

  const refreshUnlockHint = (total: number) => {
    const el = get('unlock-hint');
    if (!el) return;
    if (UNLOCK_ALL) {
      el.textContent = '全部机体与涂装已开放（调试模式）';
      el.classList.add('debug');
      return;
    }
    el.classList.remove('debug');
    const next = nextUnlock(total);
    if (!next) {
      el.textContent = '已解锁全部机体与涂装';
      return;
    }
    const name = next.kind === 'ship'
      ? PLAYER_VARIANTS.find((v) => v.id === next.id)?.name
      : SKINS.find((s) => s.id === next.id)?.name;
    const remaining = next.threshold - total;
    el.textContent = `下个解锁：${name} · 还差 ${fmt(remaining)} 分（累计 ${fmt(total)}）`;
  };

  const syncSliders = () => {
    for (const f of PASSIVE_FIELDS) {
      const input = get(`lo-${f.key}`) as HTMLInputElement | null;
      const val = get(`lo-${f.key}-val`);
      const v = active.passive[f.key];
      if (input) input.value = String(v);
      if (val) val.textContent = f.pct ? `${Math.round(v * 100)}%` : `+${Math.round(v)}`;
    }
  };

  const renderPresets = () => {
    const list = get('loadout-list');
    if (!list) return;
    list.innerHTML = '';
    if (loadouts.length === 0) {
      const empty = documentRef.createElement('div');
      empty.className = 'loadout-empty dim';
      empty.textContent = '暂无预设 · 调好机型/涂装/被动后点「保存为新预设」';
      list.appendChild(empty);
      return;
    }
    for (const lo of loadouts) {
      const card = documentRef.createElement('div');
      card.className = 'loadout-card';
      const shipName = PLAYER_VARIANTS.find((v) => v.id === lo.ship)?.name ?? lo.ship;
      const skinName = SKINS.find((s) => s.id === lo.skin)?.name ?? lo.skin;
      const p = lo.passive;
      const summary = `结构 +${Math.round(p.hull)} · 护盾 +${Math.round(p.shield)} · 火力 ${Math.round(p.firepower * 100)}% · 机动 ${Math.round(p.engine * 100)}%`;
      card.innerHTML =
        `<div class="loadout-name">${lo.name}</div>` +
        `<div class="loadout-meta">${shipName} · ${skinName}</div>` +
        `<div class="loadout-sum">${summary}</div>`;
      const actions = documentRef.createElement('div');
      actions.className = 'loadout-card-actions';
      const useBtn = documentRef.createElement('button');
      useBtn.className = 'neon-btn ghost sm';
      useBtn.type = 'button';
      useBtn.textContent = '选用';
      useBtn.addEventListener('click', () => {
        active = { ...lo, passive: { ...lo.passive } };
        applyActive(true);
      });
      const delBtn = documentRef.createElement('button');
      delBtn.className = 'neon-btn ghost sm danger';
      delBtn.type = 'button';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', () => {
        loadouts = loadouts.filter((x) => x.id !== lo.id);
        saveLoadouts(storage, loadouts);
        renderPresets();
      });
      actions.append(useBtn, delBtn);
      card.appendChild(actions);
      list.appendChild(card);
    }
  };

  // 机型/涂装/被动任一变化后：重配玩家模型 + 预览 + 写回 cfg + 同步 UI。
  const applyActive = (reconfigure = true) => {
    ensureValid();
    if (reconfigure) ctx.player.configure(active.ship, skinHexOf(active.skin));
    writeActiveLoadout(storage, active);
    if (preview) preview.showShip(active.ship, skinHexOf(active.skin));
    showShipDesc();
    refreshUnlockHint(getTotalScore());
    syncSliders();
    renderPresets();
  };

  for (const variant of PLAYER_VARIANTS) {
    const button = documentRef.createElement('button');
    button.className = 'ship-btn';
    button.dataset.id = variant.id;
    const threshold = shipUnlockThreshold(variant.id);
    button.innerHTML = (threshold > 0 && !UNLOCK_ALL)
      ? `${variant.name}<i class="lock-tag">🔒 ${fmt(threshold)}</i>`
      : variant.name;
    button.addEventListener('click', () => {
      if (!isShipUnlocked(variant.id, getTotalScore())) {
        ctx.audio.tone({ type: 'square', f0: 220, f1: 160, dur: 0.1, vol: 0.07 });
        const lineEl = get('ship-lineage');
        if (lineEl) lineEl.textContent = '';
        const descEl = get('ship-desc');
        if (descEl) {
          const { remaining } = unlockProgress(threshold, getTotalScore());
          descEl.textContent = `未解锁 · 需累计 ${fmt(threshold)} 分（当前 ${fmt(getTotalScore())}，还差 ${fmt(remaining)}）`;
        }
        return;
      }
      active.ship = variant.id;
      ctx.audio.tone({ type: 'square', f0: 620, f1: 880, dur: 0.06, vol: 0.06 });
      applyActive(true);
    });
    get('ship-sel')!.appendChild(button);
  }

  for (const skin of SKINS) {
    const button = documentRef.createElement('button');
    button.className = 'skin-btn';
    button.dataset.id = skin.id;
    button.title = skin.name;
    button.style.setProperty('--sw', `#${skin.hex.toString(16).padStart(6, '0')}`);
    button.addEventListener('click', () => {
      if (!isSkinUnlocked(skin.id, getTotalScore())) {
        ctx.audio.tone({ type: 'square', f0: 220, f1: 160, dur: 0.1, vol: 0.07 });
        const descEl = get('skin-desc');
        if (descEl) {
          const { remaining } = unlockProgress(skinUnlockThreshold(skin.id), getTotalScore());
          descEl.textContent = `未解锁 · 需累计 ${fmt(skinUnlockThreshold(skin.id))} 分（还差 ${fmt(remaining)}）`;
        }
        return;
      }
      active.skin = skin.id;
      ctx.audio.tone({ type: 'square', f0: 760, f1: 990, dur: 0.06, vol: 0.06 });
      applyActive(true);
    });
    get('skin-sel')!.appendChild(button);
  }

  for (const f of PASSIVE_FIELDS) {
    const input = get(`lo-${f.key}`) as HTMLInputElement | null;
    if (!input) continue;
    input.min = String(f.min);
    input.max = String(f.max);
    input.step = String(f.step);
    input.addEventListener('input', () => {
      const v = Number(input.value);
      active.passive = { ...active.passive, [f.key]: v };
      const val = get(`lo-${f.key}-val`);
      if (val) val.textContent = f.pct ? `${Math.round(v * 100)}%` : `+${Math.round(v)}`;
      showShipDesc();
    });
    input.addEventListener('change', () => {
      active.passive = clampPassive(active.passive);
      writeActiveLoadout(storage, active);
      syncSliders();
    });
  }

  const saveBtn = get('lo-save');
  saveBtn?.addEventListener('click', () => {
    ensureValid();
    const lo: Loadout = {
      id: newLoadoutId(),
      name: `预设 ${loadouts.length + 1}`,
      ship: active.ship,
      skin: active.skin,
      passive: { ...active.passive },
    };
    loadouts = [...loadouts, lo];
    saveLoadouts(storage, loadouts);
    renderPresets();
    ctx.audio.tone({ type: 'square', f0: 660, f1: 990, dur: 0.08, vol: 0.06 });
  });

  // 解锁状态可能随累计得分变化（局后刷新），重新点亮按钮与提示。
  const refresh = () => {
    const total = getTotalScore();
    documentRef.querySelectorAll<HTMLButtonElement>('.ship-btn').forEach((button) => {
      const unlocked = isShipUnlocked(button.dataset.id!, total);
      button.classList.toggle('locked', !unlocked);
      button.classList.toggle('active', button.dataset.id === active.ship);
    });
    documentRef.querySelectorAll<HTMLButtonElement>('.skin-btn').forEach((button) => {
      const unlocked = isSkinUnlocked(button.dataset.id!, total);
      button.classList.toggle('locked', !unlocked);
      button.classList.toggle('active', button.dataset.id === active.skin);
      const skin = SKINS.find((item) => item.id === button.dataset.id);
      button.title = unlocked ? skin!.name : `${skin!.name} · 累计 ${fmt(skinUnlockThreshold(skin!.id))} 分解锁`;
    });
    refreshUnlockHint(total);
    showShipDesc();
  };

  // 初始化：配置玩家模型 + 填充预览 + 同步所有 UI。
  applyActive(true);

  return {
    preview,
    refresh,
    getActiveLoadout: () => active,
  };
}
