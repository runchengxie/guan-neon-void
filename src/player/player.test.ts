import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

// createPlayerShip builds a neon mesh group that needs a 2D canvas (glow
// texture). Mock only that one builder so the Player logic runs headless.
vi.mock('../models/ships.js', async (importActual: any) => {
  const actual = await importActual() as any;
  const makeShip = () => {
    const g = new THREE.Group();
    g.userData = {
      type: 'player',
      radius: 2.4,
      engines: [],
      lineMat: { color: new THREE.Color(0.5, 0.5, 0.5) },
      mounts: [new THREE.Vector3(), new THREE.Vector3()],
      dispose() {},
    };
    return g;
  };
  return { ...actual, createPlayerShip: makeShip };
});

import { Player, VARIANT_STATS } from './player';

function makeCtx(): any {
  const fn = () => vi.fn();
  return {
    scene: { add: vi.fn() },
    camera: new THREE.PerspectiveCamera(),
    time: 0,
    input: {
      consumeMouse: () => ({ dx: 0, dy: 0 }),
      consumeWheel: () => 0,
      down: () => false,
      pressed: () => false,
      btn: () => false,
    },
    proj: { laserFrame: vi.fn(), novaBlast: vi.fn(), spawnMissile: vi.fn() },
    audio: {
      alarmTick: fn(), dash: fn(), nova: fn(), flare: fn(), tone: fn(),
      pickup: fn(), shoot: fn(), missile: fn(), lockOn: fn(),
      shieldHit: fn(), playerHit: fn(), explosion: fn(), gameOver: fn(),
      bossAlarm: fn(), setIntensity: fn(), enemyShoot: fn(), kamikazeWarn: fn(),
      waveClear: fn(),
    },
    fx: {
      ring: fn(), trail: fn(), sparks: fn(), shake: fn(), nova: fn(),
      flash: fn(), explode: fn(), emit: fn(), shakeEuler: new THREE.Euler(),
    },
    hud: {
      toast: fn(), skillFlash: fn(), damageFrom: fn(), damageFlash: fn(),
      hit: fn(), setWave: fn(), banner: fn(), showBoss: fn(), hideBoss: fn(),
      bossHp: fn(),
    },
    game: { addScore: fn(), registerKill: fn(), gameOver: fn(), pendingUpgrade: false },
    enemies: { list: [] },
    env: { asteroids: [] },
    metrics: { recordPoolMiss: fn(), recordSeparationChecks: fn() },
  } as any;
}

describe('strike assist hints', () => {
  it.each([false, true])('only recommends Assault when there is a wingmate (story=%s)', enabled => {
    const ctx = makeCtx();
    ctx.story = { enabled };
    ctx.input.pressed = (code: string) => code === 'KeyQ';
    const player = new Player(ctx);
    player.strikeCharge = player.maxStrikeCharge;
    player.updateSkills(1 / 60);
    expect(ctx.proj.novaBlast).toHaveBeenCalledOnce();
    expect(ctx.hud.toast).toHaveBeenCalledTimes(enabled ? 1 : 0);
  });
});

describe('VARIANT_STATS', () => {
  it('defines exactly three variants with sane stat sheets', () => {
    expect(Object.keys(VARIANT_STATS).sort()).toEqual(['interceptor', 'phantom', 'striker']);
    for (const st of Object.values(VARIANT_STATS)) {
      expect(st.hp).toBeGreaterThan(0);
      expect(st.shield).toBeGreaterThanOrEqual(0);
      expect(st.energy).toBeGreaterThan(0);
      expect(st.speed).toBeGreaterThan(0);
      expect(st.dmg).toBeGreaterThan(0);
    }
  });
});

describe('Player constructor & reset', () => {
  it('initialises stats from the chosen variant', () => {
    const p = new Player(makeCtx()) as any;
    expect(p.variantId).toBe('interceptor');
    expect(p.hp).toBe(100);
    expect(p.maxHp).toBe(100);
    expect(p.shield).toBe(60);
    expect(p.dead).toBe(false);
  });

  it('re-reads the stat sheet when the variant changes', () => {
    const p = new Player(makeCtx()) as any;
    p.configure('striker', 0xffa030);
    p.reset();
    expect(p.hp).toBe(135);
    expect(p.maxHp).toBe(135);
    expect(p.shield).toBe(85);
    expect(p.dmgMul).toBeCloseTo(1.12);
  });

  it.each([0.5, 1.8])('starts a fresh camera follow immediately at aspect %s', aspect => {
    const ctx = makeCtx();
    const p = new Player(ctx);
    const cam = ctx.camera;
    cam.position.set(850, -100, -470);
    cam.rotation.set(0.5, 1, -0.2);
    cam.aspect = aspect;
    cam.fov = 96;
    p.reset();
    const first = cam.position.clone();
    expect(first.toArray()).toEqual(aspect < 1 ? [0, 3.4, 15.5] : [0, 2.6, 10.2]);
    expect(cam.quaternion.toArray()).toEqual([0, 0, 0, 1]);
    expect(cam.fov).toBe(aspect < 1 ? 82 : 72);
    p.updateCamera(1 / 60);
    expect(cam.position).toEqual(first);
  });
});

describe('roll feedback', () => {
  it('keeps a right roll visible when the mouse steers left', () => {
    const ctx = makeCtx();
    const player = new Player(ctx);
    ctx.input.down = (code: string) => code === 'KeyD';
    ctx.input.consumeMouse = () => ({ dx: -30, dy: 0 });
    for (let i = 0; i < 20; i++) player.updateRotation(1 / 60);
    expect(player.model!.rotation.z).toBeLessThan(-0.2);
    expect(player.ship.rotation.y).toBeGreaterThan(0);
  });

  it.each([['KeyA', 1], ['KeyD', -1]] as const)('%s banks the model without moving the gun or changing roll physics', (key, sign) => {
    const ctx = makeCtx();
    const player = new Player(ctx);
    ctx.input.down = (code: string) => code === key;
    player.mounts[1].set(-1.9, -0.12, 0.2);
    for (let i = 0; i < 24; i++) player.updateRotation(1 / 60);
    // Pre-bank baseline for 24 simulation ticks at 60 Hz.
    expect(player.ship.rotation.z * sign).toBeCloseTo(0.689604, 5);
    expect(player.model!.rotation.z * sign).toBeGreaterThan(0.2);
    expect(player.model!.rotation.z * sign).toBeLessThan(0.4);
    const muzzle = player.mounts[1].clone().applyQuaternion(player.ship.quaternion);
    ctx.proj.spawnBullet = vi.fn();
    player.firePulse();
    expect(ctx.proj.spawnBullet.mock.calls[0][0].pos).toEqual(muzzle);
    ctx.input.down = () => false;
    for (let i = 0; i < 36; i++) player.updateRotation(1 / 60);
    expect(player.model!.rotation.z).toBeCloseTo(0, 2);
    player.model!.rotation.z = 0.3;
    player.reset();
    expect(player.model!.rotation.z).toBe(0);
  });
});

describe('Player.configure', () => {
  it('falls back to the interceptor variant for an unknown id', () => {
    const p = new Player(makeCtx()) as any;
    p.configure('does-not-exist', 0xffffff);
    expect(p.variantId).toBe('interceptor');
  });
});

describe('Player.applyPowerup', () => {
  it('heals hull (H) and clamps to maxHp', () => {
    const p = new Player(makeCtx()) as any;
    p.hp = 50;
    p.applyPowerup('H');
    expect(p.hp).toBe(85);
    p.applyPowerup('H'); // would exceed maxHp
    expect(p.hp).toBe(100);
  });

  it('restores shield (S) and clamps to maxShield', () => {
    const p = new Player(makeCtx()) as any;
    p.shield = 10;
    p.applyPowerup('S');
    expect(p.shield).toBe(55);
    p.shield = 40;
    p.applyPowerup('S'); // 85 would exceed maxShield (60)
    expect(p.shield).toBe(60);
  });

  it('arms missile overload (M) for the next launch', () => {
    const p = new Player(makeCtx()) as any;
    p.missileT = 0.3;
    p.applyPowerup('M');
    expect(p.overloaded).toBe(true);
    expect(p.missileT).toBe(0);
  });

  it('increments firepower (W) up to level 5, then grants score', () => {
    const ctx = makeCtx();
    const p = new Player(ctx) as any;
    p.power = 1;
    p.applyPowerup('W');
    expect(p.power).toBe(2);
    p.power = 5;
    p.applyPowerup('W');
    expect(p.power).toBe(5);
    expect(ctx.game.addScore).toHaveBeenCalledWith(500);
  });
});

describe('Player.fireMissile (unlimited ammo, cooldown-gated)', () => {
  it('fires without ammo and sets the cooldown timer', () => {
    const ctx = makeCtx();
    const p = new Player(ctx) as any;
    p.fireMissile();
    expect(ctx.proj.spawnMissile).toHaveBeenCalledTimes(1);
    expect(p.missileT).toBeGreaterThan(0);
  });

  it('overload doubles the next volley, then resets', () => {
    const ctx = makeCtx();
    const p = new Player(ctx) as any;
    p.overloaded = true;
    p.fireMissile();
    expect(ctx.proj.spawnMissile).toHaveBeenCalledTimes(2);
    expect(p.overloaded).toBe(false);
  });

  it('launches missileVolley missiles per volley', () => {
    const ctx = makeCtx();
    const p = new Player(ctx) as any;
    p.missileVolley = 3;
    p.fireMissile();
    expect(ctx.proj.spawnMissile).toHaveBeenCalledTimes(3);
  });

  it('applies the fast-reload cooldown multiplier', () => {
    const ctx = makeCtx();
    const p = new Player(ctx) as any;
    p.missileCdMul = 0.85;
    p.power = 1;
    p.fireMissile();
    expect(p.missileT).toBeCloseTo(0.5 * 0.85, 5);
  });

  it('scatters the volley across the locked target and nearby enemies', () => {
    const ctx = makeCtx();
    const a = { active: true, pos: new THREE.Vector3(0, 0, -50) };
    const b = { active: true, pos: new THREE.Vector3(10, 5, -60) };
    const p = new Player(ctx) as any;
    p.target = a;
    ctx.enemies.list = [a, b];
    p.missileScatter = 1;
    p.missileVolley = 2;
    p.fireMissile();
    // volley 2 × scatter splits one missile per target
    expect(ctx.proj.spawnMissile).toHaveBeenCalledTimes(2);
    const [first, second] = (ctx.proj.spawnMissile as any).mock.calls;
    expect(first[0].target).toBe(a);
    expect(second[0].target).toBe(b);
    expect(p.missileScatter).toBe(1); // 散射群保留，冷却可再次齐射
  });
});

describe('Player.takeDamage', () => {
  it('is ignored while invulnerable (iframes > 0)', () => {
    const ctx = makeCtx();
    const p = new Player(ctx) as any;
    p.hp = 80;
    p.shield = 20;
    p.iframes = 1;
    p.takeDamage(50, 'bullet');
    expect(p.hp).toBe(80);
    expect(p.shield).toBe(20);
  });

  it('absorbs damage with the shield before the hull', () => {
    const ctx = makeCtx();
    const p = new Player(ctx) as any;
    p.hp = 100;
    p.shield = 20;
    p.iframes = 0;
    p.takeDamage(30, 'bullet');
    expect(p.shield).toBe(0);
    expect(p.hp).toBe(90);
    expect(ctx.hud.damageFlash).toHaveBeenCalledWith('shield-hit');
  });

  it('drains the hull and triggers death when hp hits zero', () => {
    const ctx = makeCtx();
    const p = new Player(ctx) as any;
    p.hp = 5;
    p.shield = 0;
    p.iframes = 0;
    p.takeDamage(10, 'bullet');
    expect(p.dead).toBe(true);
    expect(p.hp).toBe(0);
    expect(ctx.game.gameOver).toHaveBeenCalled();
  });
});

describe('Player.onKill', () => {
  it('heals by killHeal when alive', () => {
    const p = new Player(makeCtx()) as any;
    p.hp = 50;
    p.killHeal = 10;
    p.onKill();
    expect(p.hp).toBe(60);
  });
});

describe('Player weapon switching', () => {
  it('cycles through the weapon list', () => {
    const ctx = makeCtx();
    const p = new Player(ctx) as any;
    expect(p.weapon).toBe('pulse');
    p.cycleWeapon(1);
    expect(p.weapon).toBe('missile');
    p.cycleWeapon(1);
    expect(p.weapon).toBe('laser');
    p.cycleWeapon(1); // wraps around
    expect(p.weapon).toBe('pulse');
  });

  it('setWeapon notifies the laser frame and plays a tone', () => {
    const ctx = makeCtx();
    const p = new Player(ctx) as any;
    p.setWeapon('laser');
    expect(p.weapon).toBe('laser');
    expect(ctx.proj.laserFrame).toHaveBeenCalled();
    expect(ctx.audio.tone).toHaveBeenCalled();
  });
});

describe('Player shield bubble', () => {
  it('hides the aura when the shield is depleted', () => {
    const p = new Player(makeCtx()) as any;
    p.maxShield = 60; p.shield = 0;
    p.updateShieldFx(0);
    expect(p.shieldMesh.visible).toBe(false);
  });

  it('keeps a quiet rim at full charge and fades hit and recharge pulses', () => {
    const p = new Player(makeCtx()) as any;
    p.updateShieldFx(0);
    expect(p.shieldMesh.visible).toBe(true);
    const rim = p.shieldMesh.material;
    expect(rim.wireframe).toBe(false);
    const full = rim.opacity;
    expect(full).toBeLessThan(0.15);
    p.takeDamage(30);
    p.updateShieldFx(0.05);
    expect(rim.opacity).toBeGreaterThan(full);
    p.updateShieldFx(1);
    expect(rim.opacity).toBeLessThan(full);
    p.updateRegen(0.1, 4);
    p.updateShieldFx(4);
    expect(rim.opacity).toBeGreaterThan(full);
    p.updateShieldFx(5);
    expect(rim.opacity).toBeLessThan(full);
    p.reset();
    expect(p.shieldMesh.visible).toBe(false);
  });

  it('reuses a single shield mesh across variant rebuilds', () => {
    const p = new Player(makeCtx()) as any;
    const first = p.shieldMesh;
    p.configure('striker', 0xffa030);
    expect(p.shieldMesh).toBe(first);
  });
});

describe('Player shield boost (修复僚机护盾加强)', () => {
  it('raises maxShield, marks the boosted flag and reverts on zero', () => {
    const p = new Player(makeCtx()) as any;
    p.configure('interceptor', 0xffa030);
    const base = p.maxShield;
    const color = p.shieldMesh.material.color.getHex();
    p.setShieldBoost(35);
    expect(p.shieldMesh.material.color.getHex()).not.toBe(color);
    expect(p.maxShield).toBe(base + 35);
    expect(p.shieldBoosted).toBe(true);
    p.setShieldBoost(0);
    expect(p.shieldMesh.material.color.getHex()).toBe(color);
    expect(p.maxShield).toBe(base);
    expect(p.shieldBoosted).toBe(false);
  });
});

describe('Player power aura', () => {
  it('leaves the hull edges at base brightness with no upgrades', () => {
    const p = new Player(makeCtx()) as any;
    p.updatePowerAura();
    const c = p.model.userData.lineMat.color;
    expect(c.r).toBeCloseTo(0.5, 5);
    expect(c.g).toBeCloseTo(0.5, 5);
    expect(c.b).toBeCloseTo(0.5, 5);
  });

  it('brightens the hull edges in step with total upgrade tiers', () => {
    const p = new Player(makeCtx()) as any;
    p.upStacks = { dmg: 3, rof: 2, hull: 1 }; // 6 tiers -> factor 1.36
    p.updatePowerAura();
    const c = p.model.userData.lineMat.color;
    expect(c.r).toBeCloseTo(0.5 * 1.36, 5);
    expect(c.g).toBeCloseTo(0.5 * 1.36, 5);
    expect(c.b).toBeCloseTo(0.5 * 1.36, 5);
  });

  it('caps the brightening so a maxed ship never blows out', () => {
    const p = new Player(makeCtx()) as any;
    p.upStacks = { dmg: 99 }; // far above the 16-tier cap
    p.updatePowerAura();
    const c = p.model.userData.lineMat.color;
    expect(c.r).toBeCloseTo(0.5 * 1.96, 5); // 1 + 16 * 0.06
  });

  it('rebuilds the base colour when the variant changes', () => {
    const p = new Player(makeCtx()) as any;
    p.upStacks = { dmg: 4 };
    p.updatePowerAura();
    p.configure('striker', 0xffa030);
    p.upStacks = { dmg: 4 };
    p.updatePowerAura();
    // base is re-captured from the new model; brightness still ramps from it
    const c = p.model.userData.lineMat.color;
    expect(c.r).toBeGreaterThan(0.5);
  });
});
