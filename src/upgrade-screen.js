
import { applyUpgrade, rollUpgrades, applyWingmanUpgrade, rollWingmanUpgrades } from './upgrades.js';
import { iconSvg } from './icons.js';

export function createUpgradePresenter(ctx, game, { autoTest = false } = {}) {
  // Shared presenter for both the player track and the wingman track.
  // `target` is the entity being upgraded; `roll`/`apply` operate on it.
  function present({ target, roll, apply, toastColor }) {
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

    const wrap = ctx.hud.el.upgradeCards;
    const confirmBtn = /** @type {HTMLButtonElement} */ (document.getElementById('up-confirm'));
    const skipBtn = document.getElementById('up-skip');
    wrap.innerHTML = '';

    const cards = [];
    let selected = null;

    const finish = () => {
      if (game.state !== 'upgrade') return;
      window.removeEventListener('keydown', onKey);
      game.state = 'playing';
      ctx.hud.showScreen('none');
      if (game.shouldLockPointer()) ctx.input.lock();
    };

    const select = (upgrade, card) => {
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
      ctx.hud.toast(`${selected.name} 已装备`, toastColor);
      finish();
    };

    for (const upgrade of picks) {
      const stack = target.upStacks[upgrade.id] || 0;
      const card = document.createElement('div');
      card.className = 'up-card';
      card.innerHTML = `<span class="up-icon">${iconSvg(upgrade.id)}</span>`
        + `<div class="up-name">${upgrade.name}</div>`
        + `<div class="up-desc">${upgrade.desc}</div>`
        + `<div class="up-stack">${stack > 0 ? `已装备 ${stack}/${upgrade.max}` : `可叠加 ${upgrade.max} 层`}</div>`;
      card.addEventListener('click', () => select(upgrade, card));
      wrap.appendChild(card);
      cards.push(card);
    }

    // 高亮选中 + 底部「装备」确认；键盘 1/2/3 选、Enter 确认、Esc 跳过
    const onKey = (e) => {
      if (game.state !== 'upgrade') return;
      if (e.code === 'Digit1' && cards[0]) select(picks[0], cards[0]);
      else if (e.code === 'Digit2' && cards[1]) select(picks[1], cards[1]);
      else if (e.code === 'Digit3' && cards[2]) select(picks[2], cards[2]);
      else if (e.code === 'Enter' && selected) applySelected();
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

  const showUpgrades = () => present({
    target: ctx.player,
    roll: rollUpgrades,
    apply: applyUpgrade,
    toastColor: 0x00f6ff,
  });

  const showWingmanUpgrades = () => present({
    target: ctx.wingman,
    roll: rollWingmanUpgrades,
    apply: applyWingmanUpgrade,
    toastColor: 0x39ffa0,
  });

  return { showUpgrades, showWingmanUpgrades };
}
