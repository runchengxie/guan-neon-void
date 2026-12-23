// 机库（局前准备间）screen 管理器。
//
// 从主菜单进入的独立 #hangar screen：机型/涂装浏览（沿用解锁逻辑）+ 3D 实时预览
// （createHangarPreview）+ 可保存的预设装配（含被动改装）。被动改装写回 neonvoid.cfg
// 作为「当前选用」并叠加在 player.reset() 的机型基准之上；预设列表存 neonvoid.loadouts。
//
// 与旧版差异：旧 setupHangar 嵌在菜单卡片里只做机型/涂装；现在整段搬到独立 screen，
// 并接入预览与被动改装层。返回 preview / refresh / getActiveLoadout 供 main.ts 调度。

import { locale, t } from '../i18n.js';
import { PLAYER_VARIANTS, type PlayerVariant, SKINS } from '../models/ships.js';
import {
  clampPassive,
  loadLoadouts,
  newLoadoutId,
  readActiveLoadout,
  saveLoadouts,
  writeActiveLoadout,
} from '../player/loadout.js';
import { VARIANT_STATS } from '../player/player.js';
import {
  isShipUnlocked,
  isSkinUnlocked,
  nextUnlock,
  shipUnlockThreshold,
  skinUnlockThreshold,
  UNLOCK_ALL,
  unlockProgress,
} from '../player/progression.js';
import type { VariantStats } from '../types/entities.js';
import type { Loadout, LoadoutPassive } from '../types/loadout.js';
import type { RuntimeContext } from '../types/runtime.js';
import { setupCrewQuarters } from './crew-quarters.js';
import { createHangarPreview, type HangarPreview } from './hangar-preview.js';

const fmt = (n: number) => n.toLocaleString(locale);

interface HangarOptions {
  documentRef?: Document;
  storage?: Storage;
  search?: string;
  getTotalScore?: () => number;
}

interface HangarApi {
  preview: HangarPreview | null;
  openCrewRoom(): void;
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

// 机型描述：把基础属性与被动改装合并成一句文本。
function formatShipDesc(variant: PlayerVariant, stats: VariantStats, p: LoadoutPassive): string {
  return t('hangar.stats', {
    description: variant.desc,
    series: variant.series,
    hull: Math.round(stats.hp + p.hull),
    shield: Math.round(stats.shield + p.shield),
    speed: Math.round(stats.speed * (1 + p.engine) * 100),
    firepower: Math.round(stats.dmg * (1 + p.firepower) * 100),
  });
}

// 解锁提示：返回主提示文案与是否需要 debug 样式。
function unlockHintText(total: number): { text: string; debug: boolean } {
  if (UNLOCK_ALL) return { text: t('hangar.unlock.debug'), debug: true };
  const next = nextUnlock(total);
  if (!next) return { text: t('hangar.unlock.complete'), debug: false };
  const name = next.kind === 'ship'
    ? PLAYER_VARIANTS.find((v) => v.id === next.id)?.name
    : SKINS.find((s) => s.id === next.id)?.name;
  const remaining = next.threshold - total;
  return {
    text: t('hangar.unlock.next', { name: name ?? next.id, remaining: fmt(remaining), total: fmt(total) }),
    debug: false,
  };
}

function lockedShipText(threshold: number, total: number): string {
  const { remaining } = unlockProgress(threshold, total);
  return t('hangar.unlock.ship', {
    threshold: fmt(threshold), total: fmt(total), remaining: fmt(remaining),
  });
}

// Keep generated names stable on disk. Leave custom names untouched.
function presetLabel(name: string): string {
  if (name === '当前装配') return t('hangar.preset.active');
  if (name === '预设') return t('hangar.preset.default');
  const match = /^预设 ([1-9]\d*)$/.exec(name);
  return match ? t('hangar.preset.numbered', { count: match[1] }) : name;
}

// 预设卡片：生成一张可选用/删除的 preset 卡片 DOM。
function buildPresetCard(lo: Loadout, onUse: () => void, onDelete: () => void, doc: Document): HTMLElement {
  const shipName = PLAYER_VARIANTS.find((v) => v.id === lo.ship)?.name ?? lo.ship;
  const skinName = SKINS.find((s) => s.id === lo.skin)?.name ?? lo.skin;
  const p = lo.passive;
  const summary = t('hangar.preset.stats', {
    hull: Math.round(p.hull), shield: Math.round(p.shield),
    firepower: Math.round(p.firepower * 100), speed: Math.round(p.engine * 100),
  });
  const card = doc.createElement('div');
  card.className = 'loadout-card';
  for (const [key, text] of [['name', presetLabel(lo.name)], ['meta', `${shipName} · ${skinName}`], ['sum', summary]]) {
    const field = doc.createElement('div');
    field.className = `loadout-${key}`;
    field.textContent = text;
    card.appendChild(field);
  }
  const actions = doc.createElement('div');
  actions.className = 'loadout-card-actions';
  const useBtn = doc.createElement('button');
  useBtn.className = 'neon-btn ghost sm';
  useBtn.type = 'button';
  useBtn.textContent = t('hangar.preset.use');
  useBtn.addEventListener('click', onUse);
  const delBtn = doc.createElement('button');
  delBtn.className = 'neon-btn ghost sm danger';
  delBtn.type = 'button';
  delBtn.textContent = t('hangar.preset.delete');
  delBtn.addEventListener('click', onDelete);
  actions.append(useBtn, delBtn);
  card.appendChild(actions);
  return card;
}

// 装配机型选择按钮：点击切换机体或提示未解锁。
function mountShipButtons(
  get: (id: string) => HTMLElement | null,
  getTotalScore: () => number,
  onLocked: (variant: PlayerVariant) => void,
  onSelect: (variant: PlayerVariant) => void,
  doc: Document,
): void {
  for (const variant of PLAYER_VARIANTS) {
    const button = doc.createElement('button');
    button.className = 'ship-btn';
    button.dataset.id = variant.id;
    const threshold = shipUnlockThreshold(variant.id);
    button.innerHTML = (threshold > 0 && !UNLOCK_ALL)
      ? `${variant.name}<i class="lock-tag">🔒 ${fmt(threshold)}</i>`
      : variant.name;
    button.addEventListener('click', () => {
      if (!isShipUnlocked(variant.id, getTotalScore())) {
        onLocked(variant);
        return;
      }
      onSelect(variant);
    });
    get('ship-sel')!.appendChild(button);
  }
}

// 装配涂装选择按钮：点击切换涂装或提示未解锁。
function mountSkinButtons(
  get: (id: string) => HTMLElement | null,
  getTotalScore: () => number,
  onLocked: (skin: (typeof SKINS)[number]) => void,
  onSelect: (skin: (typeof SKINS)[number]) => void,
  doc: Document,
): void {
  for (const skin of SKINS) {
    const button = doc.createElement('button');
    button.className = 'skin-btn';
    button.dataset.id = skin.id;
    button.title = skin.name;
    button.style.setProperty('--sw', `#${skin.hex.toString(16).padStart(6, '0')}`);
    button.addEventListener('click', () => {
      if (!isSkinUnlocked(skin.id, getTotalScore())) {
        onLocked(skin);
        return;
      }
      onSelect(skin);
    });
    get('skin-sel')!.appendChild(button);
  }
}

// 装配被动改装滑条：拖动即时预览，松手后校验并持久化。
function mountPassiveSliders(
  get: (id: string) => HTMLElement | null,
  active: Loadout,
  storage: Storage,
  onInput: () => void,
  onSync: () => void,
): void {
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
      onInput();
    });
    input.addEventListener('change', () => {
      active.passive = clampPassive(active.passive);
      writeActiveLoadout(storage, active);
      onSync();
    });
  }
}

// 解锁状态可能随累计得分变化（局后刷新），重新点亮机型/涂装按钮。
function refreshUnlockButtons(
  doc: Document,
  active: Loadout,
  getTotalScore: () => number,
): void {
  const total = getTotalScore();
  const message = doc.getElementById('skin-desc');
  if (message) message.textContent = '';
  doc.querySelectorAll<HTMLButtonElement>('.ship-btn').forEach((button) => {
    const unlocked = isShipUnlocked(button.dataset.id!, total);
    button.classList.toggle('locked', !unlocked);
    button.classList.toggle('active', button.dataset.id === active.ship);
  });
  doc.querySelectorAll<HTMLButtonElement>('.skin-btn').forEach((button) => {
    const unlocked = isSkinUnlocked(button.dataset.id!, total);
    button.classList.toggle('locked', !unlocked);
    button.classList.toggle('active', button.dataset.id === active.skin);
    const skin = SKINS.find((item) => item.id === button.dataset.id)!;
    button.title = unlocked ? skin.name : t('hangar.unlock.paintTitle', {
      name: skin.name, threshold: fmt(skinUnlockThreshold(skin.id)),
    });
  });
}

// 装配「保存为新预设」按钮：把当前机型/涂装/被动存成一条预设。
function mountSaveButton(
  get: (id: string) => HTMLElement | null,
  ensureValid: () => void,
  getLoadouts: () => Loadout[],
  setLoadouts: (list: Loadout[]) => void,
  getActive: () => Loadout,
  storage: Storage,
  renderPresets: () => void,
  onSaved: () => void,
): void {
  const saveBtn = get('lo-save');
  saveBtn?.addEventListener('click', () => {
    ensureValid();
    const active = getActive();
    const loadouts = getLoadouts();
    const lo: Loadout = {
      id: newLoadoutId(),
      name: `预设 ${loadouts.length + 1}`,
      ship: active.ship,
      skin: active.skin,
      passive: { ...active.passive },
    };
    setLoadouts([...loadouts, lo]);
    saveLoadouts(storage, getLoadouts());
    renderPresets();
    onSaved();
  });
}

// 机型描述区域：写入当前机型的描述与谱系文本。
function showShipDesc(get: (id: string) => HTMLElement | null, active: Loadout): void {
  const variant = PLAYER_VARIANTS.find((v) => v.id === active.ship);
  if (!variant) return;
  const stats = VARIANT_STATS[variant.id];
  const p = active.passive;
  const el = get('ship-desc');
  if (el) el.textContent = formatShipDesc(variant, stats, p);
  const lineEl = get('ship-lineage');
  if (lineEl) lineEl.textContent = t('hangar.lineage', { lineage: variant.lineage });
}

// 解锁提示区域：显示下一个解锁目标或调试开放状态。
function refreshUnlockHint(get: (id: string) => HTMLElement | null, total: number): void {
  const el = get('unlock-hint');
  if (!el) return;
  const hint = unlockHintText(total);
  el.textContent = hint.text;
  el.classList.toggle('debug', hint.debug);
}

// 被动滑条数值对齐到 active.passive。
function syncSliders(get: (id: string) => HTMLElement | null, active: Loadout): void {
  for (const f of PASSIVE_FIELDS) {
    const input = get(`lo-${f.key}`) as HTMLInputElement | null;
    const val = get(`lo-${f.key}-val`);
    const v = active.passive[f.key];
    if (input) input.value = String(v);
    if (val) val.textContent = f.pct ? `${Math.round(v * 100)}%` : `+${Math.round(v)}`;
  }
}

function validateSelection(active: Loadout, score: number) {
  if (!PLAYER_VARIANTS.some((v) => v.id === active.ship) || !isShipUnlocked(active.ship, score)) {
    active.ship = 'interceptor';
  }
  if (!SKINS.some((s) => s.id === active.skin)) active.skin = 'cyan';
}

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
  const openCrewRoom = setupCrewQuarters(documentRef, preview, () => ctx.settings.companionMode);

  // Sliders share this live object. Saved presets keep their own passive values.
  const active: Loadout = readActiveLoadout(storage);
  let loadouts: Loadout[] = loadLoadouts(storage);

  const query = new URLSearchParams(search);
  if (query.get('ship')) active.ship = query.get('ship')!;
  if (query.get('skin')) active.skin = query.get('skin')!;

  const skinHexOf = (id: string) => SKINS.find((s) => s.id === id)?.hex ?? 0x00f6ff;

  const ensureValid = () => validateSelection(active, getTotalScore());

  const renderPresets = () => {
    const list = get('loadout-list');
    if (!list) return;
    list.innerHTML = '';
    if (loadouts.length === 0) {
      const empty = documentRef.createElement('div');
      empty.className = 'loadout-empty dim';
      empty.textContent = t('hangar.preset.empty');
      list.appendChild(empty);
      return;
    }
    for (const lo of loadouts) {
      const card = buildPresetCard(
        lo,
        () => {
          Object.assign(active, lo, { passive: { ...lo.passive } });
          applyActive();
        },
        () => {
          loadouts = loadouts.filter((x) => x.id !== lo.id);
          saveLoadouts(storage, loadouts);
          renderPresets();
        },
        documentRef,
      );
      list.appendChild(card);
    }
  };

  // The selection and unlock state can change in the hangar or after a run.
  const refresh = () => {
    refreshUnlockButtons(documentRef, active, getTotalScore);
    refreshUnlockHint(get, getTotalScore());
    showShipDesc(get, active);
  };

  const applyActive = () => {
    ensureValid();
    ctx.player.configure(active.ship, skinHexOf(active.skin));
    writeActiveLoadout(storage, active);
    if (preview) preview.showShip(active.ship, skinHexOf(active.skin));
    refresh();
    syncSliders(get, active);
    renderPresets();
  };

  mountShipButtons(
    get,
    getTotalScore,
    (variant) => {
      ctx.audio.tone({ type: 'square', f0: 220, f1: 160, dur: 0.1, vol: 0.07 });
      const lineEl = get('ship-lineage');
      if (lineEl) lineEl.textContent = '';
      const descEl = get('ship-desc');
      if (descEl) descEl.textContent = lockedShipText(shipUnlockThreshold(variant.id), getTotalScore());
    },
    (variant) => {
      active.ship = variant.id;
      ctx.audio.tone({ type: 'square', f0: 620, f1: 880, dur: 0.06, vol: 0.06 });
      applyActive();
    },
    documentRef,
  );

  mountSkinButtons(
    get,
    getTotalScore,
    (skin) => {
      ctx.audio.tone({ type: 'square', f0: 220, f1: 160, dur: 0.1, vol: 0.07 });
      const descEl = get('skin-desc');
      if (descEl) {
        const threshold = skinUnlockThreshold(skin.id);
        const { remaining } = unlockProgress(threshold, getTotalScore());
        descEl.textContent = t('hangar.unlock.paint', { threshold: fmt(threshold), remaining: fmt(remaining) });
      }
    },
    (skin) => {
      active.skin = skin.id;
      ctx.audio.tone({ type: 'square', f0: 760, f1: 990, dur: 0.06, vol: 0.06 });
      applyActive();
    },
    documentRef,
  );

  mountPassiveSliders(get, active, storage,
    () => showShipDesc(get, active),
    () => syncSliders(get, active),
  );

  mountSaveButton(get, ensureValid, () => loadouts,
    (list) => { loadouts = list; }, () => active, storage, renderPresets,
    () => ctx.audio.tone({ type: 'square', f0: 660, f1: 990, dur: 0.08, vol: 0.06 }),
  );

  // 初始化：配置玩家模型 + 填充预览 + 同步所有 UI。
  applyActive();

  return {
    preview,
    openCrewRoom,
    refresh,
    getActiveLoadout: () => active,
  };
}
