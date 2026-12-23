import { Vector3 } from 'three';
import { t } from '../i18n.js';
import type { EnemyEntity, RuntimeContext } from '../types/runtime.js';

type Mode = 'laser' | 'missile' | 'barrage';

function live(e: EnemyEntity) {
  return e.active && !e.tutorial && e.hp > 0 && e.spawnT <= 0.15;
}

export class CarrierSupport {
  cooldown = 0;
  calls = 0;
  integrity = 3;
  threat: EnemyEntity | null = null;
  countdown = 10;
  private rescue = -1;
  private readonly launchPoint = new Vector3();
  readonly drone = new Vector3();

  get rescuing() { return this.enabled && this.rescue > 0; }
  get escorting() { return this.active && this.wave === 11 && this.integrity > 0; }
  private wave = 0;
  private gun = 2.5;
  private mark: EnemyEntity | null = null;
  private weapon: Mode = 'laser';
  private beam: EnemyEntity | null = null;
  private ticks = 0;
  private wait = 0;
  private readonly point = new Vector3();
  private readonly ctx: RuntimeContext;

  constructor(ctx: RuntimeContext) {
    this.ctx = ctx;
  }

  get enabled() {
    const { story, game } = this.ctx;
    return story?.enabled && story.prologueActive === false && !game.practice;
  }

  get active() {
    const { game, enemies, player } = this.ctx;
    return this.enabled && game.state === 'playing' && enemies.state === 'active' && !player.dead;
  }

  get target() {
    return this.active && this.mark && live(this.mark) ? this.mark : null;
  }

  get mode() {
    return this.target ? this.weapon : null;
  }

  reset() {
    this.cooldown = this.calls = this.wave = 0;
    this.integrity = 3;
    this.threat = null;
    this.rescue = -1;
    this.gun = 2.5;
    this.mark = this.beam = null;
  }

  private visible(e: EnemyEntity) {
    if (!live(e)) return false;
    const p = this.point.copy(e.pos).project(this.ctx.camera);
    return Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95 && Math.abs(p.z) < 1;
  }

  private preview() {
    const { player, enemies } = this.ctx;
    let rank = Infinity;
    let mark: EnemyEntity | null = null;
    let count = 0;
    for (const e of enemies.list) {
      if (!this.visible(e)) continue;
      count++;
      const score = e === player.target ? -1 : this.point.x ** 2 + this.point.y ** 2;
      if (score < rank) {
        rank = score;
        mark = e;
      }
    }
    this.mark = mark;
    this.weapon = 'laser';
    if (!mark || mark.isBoss || count < 2) return;
    this.weapon = 'missile';
    for (const e of enemies.list) {
      if (e !== mark && live(e) && e.pos.distanceToSquared(mark.pos) < 85 ** 2) {
        this.weapon = 'barrage';
        break;
      }
    }
  }

  private rescuePilot(dt: number) {
    const { player, env, hud, fx } = this.ctx;
    if (this.rescue < 0 && this.active && player.hp <= player.maxHp * 0.25) {
      this.rescue = 2.5;
      this.launchPoint.copy(env.supportOrigin);
      hud.toast(t('support.drone'), 0x57ffd1);
    }
    if (this.rescue <= 0) return;
    this.rescue = Math.max(0, this.rescue - dt);
    this.drone.lerpVectors(player.pos, this.launchPoint, (this.rescue / 2.5) ** 2);
    if (!this.rescue) {
      player.hp = Math.min(player.maxHp, player.hp + 12);
      fx.ring(player.pos, 0x57ffd1, 3, 22);
    }
  }

  private escort(dt: number) {
    const { enemies, hud, fx } = this.ctx;
    if (!this.threat || !live(this.threat)) {
      this.threat = enemies.list.find(e => live(e) && !e.isBoss) ?? null;
      this.countdown = 10;
    }
    if (!this.threat) return;
    this.countdown -= dt;
    if (this.countdown > 0) return;
    fx.supportFire('raid', this.threat.pos);
    this.integrity--;
    this.countdown = 10;
    if (!this.integrity) hud.toast(t('support.failed'), 0xff9879);
  }

  finishEscort() {
    if (!this.escorting) return;
    const { player, hud } = this.ctx;
    player.shield = Math.min(player.maxShield, player.shield + 15);
    hud.toast(t('support.saved'), 0x57ffd1);
    this.threat = null;
  }

  private defend(dt: number) {
    const { player, proj, enemies, fx } = this.ctx;
    this.gun -= dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!this.cooldown) {
      const ms = proj.nearestHostileMissile(player.pos, 180, true);
      if (ms) {
        ms.active = false;
        ms.mesh.visible = false;
        this.cooldown = 7;
        fx.supportFire('intercept', ms.pos);
        return;
      }
    }
    if (this.gun > 0) return;
    this.gun = 2.5;
    for (const e of enemies.list) {
      if (e.isBoss || !live(e) || e.hp <= 1 || e.pos.distanceToSquared(player.pos) > 420 ** 2) continue;
      fx.supportFire('gun', e.pos);
      enemies.damage(e, Math.min(5, e.hp - 1), e.pos, 'carrier');
      break;
    }
  }

  update(dt: number) {
    if (this.enabled && this.ctx.game.state === 'playing' && !this.ctx.player.dead) this.rescuePilot(dt);
    if (!this.active) {
      this.mark = this.beam = null;
      return;
    }
    if (this.wave !== this.ctx.enemies.wave) {
      this.wave = this.ctx.enemies.wave;
      this.calls = 0;
    }
    if (this.escorting) this.escort(dt);
    if (this.wave !== 11 || this.integrity) this.defend(dt);
    this.wait -= dt;
    if (this.beam && !live(this.beam)) this.beam = null;
    if (this.beam && this.wait <= 0) this.pulse(this.beam);
    this.preview();
  }

  private pulse(e: EnemyEntity) {
    this.ctx.fx.supportFire('laser', e.pos);
    this.ctx.enemies.damage(e, 32, e.pos, 'carrier');
    this.wait = 0.15;
    if (--this.ticks <= 0) this.beam = null;
  }

  private launch(target: EnemyEntity) {
    const { proj, env, fx } = this.ctx;
    const pos = env.supportOrigin;
    const dir = this.point.subVectors(target.pos, pos).normalize();
    if (!proj.spawnMissile({ pos, dir, target, dmg: 65, speed: 840, maxSpeed: 960,
      turnRate: 5, life: 5, carrier: true })) return false;
    fx.supportFire('missile', target.pos);
    return true;
  }

  // Commit the displayed mark, never a new target under the same key press.
  fire() {
    const mark = this.target;
    if (!mark || !this.visible(mark)) return false;
    const { enemies, fx } = this.ctx;
    if (this.weapon === 'missile') {
      if (!this.launch(mark)) return false;
      let count = 1;
      for (const e of enemies.list) {
        if (e === mark || !this.visible(e)) continue;
        if (!this.launch(e) || ++count === 3) break;
      }
    } else if (this.weapon === 'barrage') {
      fx.supportFire('barrage', mark.pos);
      for (const e of enemies.list) {
        if (live(e) && e.pos.distanceToSquared(mark.pos) < 85 ** 2) enemies.damage(e, 54, e.pos, 'carrier');
      }
    } else {
      this.beam = mark;
      this.ticks = 5;
      this.pulse(mark);
    }
    this.calls++;
    return true;
  }
}
