
import { VARIANT_STATS } from './player.js';
import { PLAYER_VARIANTS, SKINS } from './ships.js';

export function setupHangar(ctx, {
  documentRef = document,
  storage = localStorage,
  search = location.search,
} = {}) {
  const get = (id) => documentRef.getElementById(id);
  let config;
  try {
    config = JSON.parse(storage.getItem('neonvoid.cfg') || '{}');
  } catch {
    config = {};
  }

  const query = new URLSearchParams(search);
  if (query.get('ship')) config.ship = query.get('ship');
  if (query.get('skin')) config.skin = query.get('skin');
  if (!PLAYER_VARIANTS.some((variant) => variant.id === config.ship)) config.ship = 'interceptor';
  if (!SKINS.some((skin) => skin.id === config.skin)) config.skin = 'cyan';

  const apply = () => {
    const skin = SKINS.find((item) => item.id === config.skin);
    ctx.player.configure(config.ship, skin.hex);
    storage.setItem('neonvoid.cfg', JSON.stringify(config));

    const variant = PLAYER_VARIANTS.find((item) => item.id === config.ship);
    const stats = VARIANT_STATS[variant.id];
    get('ship-desc').textContent =
      `${variant.desc} · 结构 ${stats.hp} · 护盾 ${stats.shield} · 速度 ${Math.round(stats.speed * 100)}% · 火力 ${Math.round(stats.dmg * 100)}%`;
    for (const button of documentRef.querySelectorAll('.ship-btn')) {
      button.classList.toggle('active', button.dataset.id === config.ship);
    }
    for (const button of documentRef.querySelectorAll('.skin-btn')) {
      button.classList.toggle('active', button.dataset.id === config.skin);
    }
  };

  for (const variant of PLAYER_VARIANTS) {
    const button = documentRef.createElement('button');
    button.className = 'ship-btn';
    button.dataset.id = variant.id;
    button.textContent = variant.name;
    button.addEventListener('click', () => {
      config.ship = variant.id;
      ctx.audio.tone({ type: 'square', f0: 620, f1: 880, dur: 0.06, vol: 0.06 });
      apply();
    });
    get('ship-sel').appendChild(button);
  }

  for (const skin of SKINS) {
    const button = documentRef.createElement('button');
    button.className = 'skin-btn';
    button.dataset.id = skin.id;
    button.title = skin.name;
    button.style.setProperty('--sw', `#${skin.hex.toString(16).padStart(6, '0')}`);
    button.addEventListener('click', () => {
      config.skin = skin.id;
      ctx.audio.tone({ type: 'square', f0: 760, f1: 990, dur: 0.06, vol: 0.06 });
      apply();
    });
    get('skin-sel').appendChild(button);
  }

  apply();
  return { config, apply };
}
