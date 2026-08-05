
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
import type { RuntimeContext } from './types/runtime.js';

const fmt = (n: number) => n.toLocaleString('zh-CN');

interface HangarConfig {
  ship: string;
  skin: string;
  [key: string]: unknown;
}

// oxlint-disable-next-line max-lines-per-function -- 机库装配函数，计划拆分为机体/涂装/解锁的初始化子函数
export function setupHangar(ctx: RuntimeContext, {
  documentRef = document,
  storage = localStorage,
  search = location.search,
  getTotalScore = (): number => 0,
}: {
  documentRef?: Document;
  storage?: Storage;
  search?: string;
  getTotalScore?: () => number;
} = {}) {
  const get = (id: string): HTMLElement | null => documentRef.getElementById(id);
  let config: HangarConfig;
  try {
    config = JSON.parse(storage.getItem('neonvoid.cfg') || '{}') as HangarConfig;
  } catch {
    config = { ship: 'interceptor', skin: 'cyan' };
  }

  const query = new URLSearchParams(search);
  if (query.get('ship')) config.ship = query.get('ship') as string;
  if (query.get('skin')) config.skin = query.get('skin') as string;
  if (!PLAYER_VARIANTS.some((variant) => variant.id === config.ship)) config.ship = 'interceptor';
  if (!SKINS.some((skin) => skin.id === config.skin)) config.skin = 'cyan';

  const ensureUnlockedSelection = () => {
    const total = getTotalScore();
    if (!isShipUnlocked(config.ship, total)) config.ship = 'interceptor';
    if (!isSkinUnlocked(config.skin, total)) config.skin = 'cyan';
  };

  const showShipDesc = (variant: typeof PLAYER_VARIANTS[number]) => {
    const stats = VARIANT_STATS[variant.id];
    get('ship-desc')!.textContent =
      `${variant.desc} · ${variant.series} · 结构 ${stats.hp} · 护盾 ${stats.shield} · 速度 ${Math.round(stats.speed * 100)}% · 火力 ${Math.round(stats.dmg * 100)}%`;
    const lineEl = get('ship-lineage');
    if (lineEl) lineEl.textContent = `谱系：${variant.lineage}`;
  };

  const showLockHint = (el: HTMLElement, threshold: number) => {
    const { remaining } = unlockProgress(threshold, getTotalScore());
    el.textContent =
      `未解锁 · 需累计 ${fmt(threshold)} 分（当前 ${fmt(getTotalScore())}，还差 ${fmt(remaining)}）`;
    const lineEl = get('ship-lineage');
    if (lineEl) lineEl.textContent = '';
  };

  const refresh = () => {
    const total = getTotalScore();
    for (const button of documentRef.querySelectorAll<HTMLButtonElement>('.ship-btn')) {
      const unlocked = isShipUnlocked(button.dataset.id!, total);
      button.classList.toggle('locked', !unlocked);
      button.classList.toggle('active', button.dataset.id === config.ship);
    }
    for (const button of documentRef.querySelectorAll<HTMLButtonElement>('.skin-btn')) {
      const unlocked = isSkinUnlocked(button.dataset.id!, total);
      button.classList.toggle('locked', !unlocked);
      button.classList.toggle('active', button.dataset.id === config.skin);
      const skin = SKINS.find((item) => item.id === button.dataset.id);
      button.title = unlocked ? skin!.name : `${skin!.name} · 累计 ${fmt(skinUnlockThreshold(skin!.id))} 分解锁`;
    }
    refreshUnlockHint(total);
  };

  // Persistent "next unlock" line so the meta loop stays visible without
  // forcing the player to click a locked item. Shows a debug note while the
  // temporary UNLOCK_ALL bypass is on.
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

  const apply = () => {
    ensureUnlockedSelection();
    const skin = SKINS.find((item) => item.id === config.skin);
    ctx.player.configure(config.ship, skin!.hex);
    storage.setItem('neonvoid.cfg', JSON.stringify(config));
    showShipDesc(PLAYER_VARIANTS.find((item) => item.id === config.ship)!);
    get('skin-desc')!.textContent = '';
    refresh();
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
        showLockHint(get('ship-desc')!, threshold);
        return;
      }
      config.ship = variant.id;
      ctx.audio.tone({ type: 'square', f0: 620, f1: 880, dur: 0.06, vol: 0.06 });
      apply();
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
        showLockHint(get('skin-desc')!, skinUnlockThreshold(skin.id));
        return;
      }
      config.skin = skin.id;
      ctx.audio.tone({ type: 'square', f0: 760, f1: 990, dur: 0.06, vol: 0.06 });
      apply();
    });
    get('skin-sel')!.appendChild(button);
  }

  apply();
  return { config, apply, refresh };
}
