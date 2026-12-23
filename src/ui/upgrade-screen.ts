import { applyCompanionUpgrade, applyUpgrade, type CompanionUpgrade, rollCompanionUpgrades, rollUpgrades, type Upgrade } from '../combat/upgrades.js';
import type { Companion } from '../companions/companion.js';
import { t } from '../i18n.js';
import type { Player } from '../player/player.js';
import { CHAPTERS } from '../story/chapters.js';
import { getCompanionVoicePack } from '../story/story-data.js';
import type { RuntimeContext } from '../types/runtime.js';
import { iconSvg } from './icons.js';

interface UpgradableTarget {
  upStacks: Record<string, number>;
}

interface PresentOptions<T extends UpgradableTarget, U extends { id: string; name: string; desc: string; max: number }> {
  target: T;
  roll: (target: T, n: number) => U[];
  apply: (target: T, upgrade: U) => boolean;
  toastColor: number;
  toastAvatar?: string | null;
  presentText?: (text: string) => string;
}

export function createUpgradePresenter(ctx: RuntimeContext, game: RuntimeContext['game'], { autoTest = false }: { autoTest?: boolean } = {}) {
  // Shared presenter for both the player track and the companion track.
  // `target` is the entity being upgraded; `roll`/`apply` operate on it.
  function present<T extends UpgradableTarget, U extends { id: string; name: string; desc: string; max: number }>({
    target,
    roll,
    apply,
    toastColor,
    toastAvatar = null,
    presentText = (text) => text,
  }: PresentOptions<T, U>) {
    const picks = roll(target, 3);
    if (picks.length === 0) return;
    if (autoTest) {
      apply(target, picks[0]);
      console.log(`[autotest] upgrade: ${picks[0].id}`);
      return;
    }

    game.state = 'upgrade';
    ctx.audio.laserStop();
    ctx.audio.upgradeShow();
    if (game.shouldLockPointer()) ctx.input.unlock();

    // 母舰机库徽标：显示当前防区与防御层代号。
    const wave = ctx.enemies?.wave ?? 0;
    const chapter = CHAPTERS.find((c) => wave >= c.startWave && wave <= c.endWave);
    const badge = document.getElementById('up-chapter');
    if (badge) {
      badge.textContent = chapter
        ? t('flight.sector', { sector: CHAPTERS.indexOf(chapter) + 1, code: chapter.code })
        : '';
    }

    const wrap = ctx.hud.el.upgradeCards;
    const confirmBtn = document.getElementById('up-confirm') as HTMLButtonElement;
    const skipBtn = document.getElementById('up-skip');
    wrap.innerHTML = '';

    const cards: HTMLDivElement[] = [];
    let selected: U | null = null;

    const finish = () => {
      if (game.state !== 'upgrade') return;
      window.removeEventListener('keydown', onKey);
      game.state = 'playing';
      ctx.hud.showScreen('none');
      if (game.shouldLockPointer()) ctx.input.lock();
    };

    const select = (upgrade: U, card: HTMLDivElement) => {
      for (const c of cards) c.classList.remove('selected');
      card.classList.add('selected');
      selected = upgrade;
      confirmBtn.disabled = false;
      ctx.audio.tone({ type: 'square', f0: 520, f1: 760, dur: 0.06, vol: 0.06 });
    };

    const applySelected = () => {
      if (!selected || game.state !== 'upgrade') return;
      if (!apply(target, selected)) return;
      ctx.audio.upgradeSelect();
      ctx.hud.toast(t('flight.equipped', { name: presentText(selected.name) }), toastColor, toastAvatar);
      finish();
    };

    for (const upgrade of picks) {
      const stack = target.upStacks[upgrade.id] || 0;
      const card = document.createElement('div') as HTMLDivElement;
      card.className = 'up-card';
      card.innerHTML = `<span class="up-icon">${iconSvg(upgrade.id)}</span>`
        + `<div class="up-name">${presentText(upgrade.name)}</div>`
        + `<div class="up-desc">${presentText(upgrade.desc)}</div>`
        + `<div class="up-stack">${stack > 0 ? t('flight.level', { count: stack, max: upgrade.max }) : t('flight.levels', { max: upgrade.max })}</div>`;
      card.addEventListener('click', () => select(upgrade, card));
      wrap.appendChild(card);
      cards.push(card);
    }

    // 高亮选中 + 底部「装备」确认；键盘 1/2/3 选、Enter 确认、Esc 跳过
    const onKey = (e: KeyboardEvent) => {
      if (game.state !== 'upgrade') return;
      if (e.code === 'Digit1' && cards[0]) select(picks[0], cards[0]);
      else if (e.code === 'Digit2' && cards[1]) select(picks[1], cards[1]);
      else if (e.code === 'Digit3' && cards[2]) select(picks[2], cards[2]);
      else if (e.code === 'Enter' && selected && !(e.target instanceof HTMLButtonElement)) applySelected();
      else if (e.code === 'Escape') finish();
    };
    window.addEventListener('keydown', onKey);

    confirmBtn.disabled = true;
    confirmBtn.onclick = applySelected;
    if (skipBtn) {
      skipBtn.onclick = () => {
        ctx.audio.tone({ type: 'square', f0: 320, f1: 220, dur: 0.08, vol: 0.06 });
        finish();
      };
    }

    ctx.hud.showScreen('upgrade');
  }

  const showUpgrades = () => present<Player, Upgrade>({
    target: ctx.player,
    roll: rollUpgrades,
    apply: applyUpgrade,
    toastColor: 0x00f6ff,
  });

  const showCompanionUpgrades = () => {
    present<Companion, CompanionUpgrade>({
      target: ctx.companion!,
      roll: rollCompanionUpgrades,
      apply: applyCompanionUpgrade,
      toastColor: 0x39ffa0,
      toastAvatar: getCompanionVoicePack('assault').portrait.smile,
    });
  };

  return { showUpgrades, showCompanionUpgrades };
}
