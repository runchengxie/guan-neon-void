
import { applyUpgrade, rollUpgrades } from './upgrades.js';

export function createUpgradePresenter(ctx, game, { autoTest = false } = {}) {
  return function showUpgrades() {
    const picks = rollUpgrades(ctx.player, 3);
    if (picks.length === 0) return;
    if (autoTest) {
      applyUpgrade(ctx.player, picks[0]);
      console.log(`[autotest] upgrade: ${picks[0].id}`);
      return;
    }

    game.state = 'upgrade';
    ctx.audio.laserStop();
    ctx.audio.upgradeShow();
    if (game.shouldLockPointer()) ctx.input.unlock();
    const wrap = ctx.hud.el.upgradeCards;
    wrap.innerHTML = '';
    for (const upgrade of picks) {
      const stack = ctx.player.upStacks[upgrade.id] || 0;
      const card = document.createElement('div');
      card.className = 'up-card';
      card.innerHTML = `<span class="up-icon">${upgrade.icon}</span>`
        + `<div class="up-name">${upgrade.name}</div>`
        + `<div class="up-desc">${upgrade.desc}</div>`
        + `<div class="up-stack">${stack > 0 ? `已装备 ${stack}/${upgrade.max}` : `可叠加 ${upgrade.max} 层`}</div>`;
      card.addEventListener('click', () => {
        if (game.state !== 'upgrade') return;
        if (!applyUpgrade(ctx.player, upgrade)) return;
        ctx.audio.upgradeSelect();
        ctx.hud.toast(`${upgrade.name} 已装备`, 0x00f6ff);
        game.state = 'playing';
        ctx.hud.showScreen('none');
        if (game.shouldLockPointer()) ctx.input.lock();
      });
      wrap.appendChild(card);
    }
    ctx.hud.showScreen('upgrade');
  };
}
