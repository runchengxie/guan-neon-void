import { Matrix4, Quaternion, Vector3 } from 'three';
import { CHAPTERS, type ChapterDef } from './chapters.js';
import { segmentSphereHit } from './collision.js';
import type { RuntimeContext } from './types/runtime.js';
import { viewHeight, viewWidth } from './viewport.js';

const RADIUS = 13;

interface FlightState {
  game: Pick<RuntimeContext['game'], 'state' | 'autoTest' | 'pendingUpgrade'>;
  story: Pick<RuntimeContext['story'], 'enabled' | 'prologueActive'>;
  enemies: Pick<RuntimeContext['enemies'], 'wave' | 'state' | 'waveBonus' | 'stateT'>;
  player: Pick<RuntimeContext['player'], 'pos' | 'vel' | 'speedMul' | 'dead'> & { ship: { quaternion: Quaternion } };
  env: { asteroids: readonly { active: boolean; radius: number; group: { position: Vector3 } }[] };
}

// Intersect the swept flight segment with the gate plane, not a sphere:
// grazing the volume from the side or reversing through it does not count.
export function crossesGate(start: Vector3, end: Vector3, center: Vector3, normal: Vector3) {
  const plane = center.dot(normal);
  const from = start.dot(normal) - plane;
  const to = end.dot(normal) - plane;
  if (from >= 0 || to < 0) return false;
  const t = -from / (to - from);
  const x = start.x + t * (end.x - start.x) - center.x;
  const y = start.y + t * (end.y - start.y) - center.y;
  const z = start.z + t * (end.z - start.z) - center.z;
  return x * x + y * y + z * z <= RADIUS * RADIUS;
}

function clearLane(a: Vector3, b: Vector3, rocks: FlightState['env']['asteroids']) {
  // Stay inside the boundary warning and allow for the hull and five seconds
  // of asteroid drift (at most 2.5 units/s) anywhere along either leg.
  if (b.lengthSq() > (1030 - RADIUS) ** 2) return false;
  for (const rock of rocks) {
    if (!rock.active) continue;
    const p = rock.group.position;
    if (segmentSphereHit(a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z,
      p.x, p.y, p.z, rock.radius + RADIUS + 2.6 + 12.5) >= 0) return false;
  }
  return true;
}

export class BeaconFlight {
  readonly gates = [new Vector3(), new Vector3()];
  readonly orientation = new Quaternion();
  private readonly forward = new Vector3();
  private readonly previous = new Vector3();
  private lastWave = 0;
  private completed?: ChapterDef;
  private checkAt = 0;
  chapter?: ChapterDef;
  hint = '';
  next = 2;

  get active() { return this.next < this.gates.length; }

  reset() {
    this.lastWave = 0;
    this.completed = undefined;
    this.chapter = undefined;
    this.hint = '';
    this.next = 2;
  }

  private prepare(wave: number) {
    this.lastWave = wave;
    this.next = 2;
    this.chapter = CHAPTERS.find(ch => ch !== this.completed && (wave === ch.startWave || wave === ch.startWave + 1));
    this.hint = this.chapter?.courseHint ?? '';
    this.checkAt = 5;
  }

  private missed() {
    this.next = 2;
    this.checkAt = -1;
    this.hint = this.lastWave === this.chapter?.startWave ? '下一波结束后还能试一次' : '可从章节跳转重试';
  }

  private tryLaunch({ player, enemies, env }: FlightState, chapter: ChapterDef) {
    const remaining = enemies.stateT;
    const cruise = 34 * player.speedMul;
    // Stretch only the forward axis so a tuned engine still leaves time to turn.
    const stretch = Math.max(1, cruise / 40);
    const budget = 120 * stretch / cruise + 0.2;
    if (remaining < budget) return this.missed();
    this.checkAt = remaining - 0.1;
    this.orientation.copy(player.ship.quaternion);
    this.forward.set(0, 0, -1).applyQuaternion(this.orientation);
    if (player.vel.lengthSq() > (cruise * 1.25) ** 2 || player.vel.dot(this.forward) < cruise * 0.5) {
      this.hint = '松开加减速和推进，保持巡航';
      return;
    }
    const route = chapter.course;
    this.previous.copy(player.pos);
    const [first, second] = this.gates;
    first.set(route[0], route[1], -50 * stretch).applyQuaternion(this.orientation).add(player.pos);
    second.set(route[2], route[3], -106 * stretch).applyQuaternion(this.orientation).add(player.pos);
    if (player.pos.lengthSq() > 1030 ** 2 || !clearLane(player.pos, first, env.asteroids) || !clearLane(first, second, env.asteroids)) {
      this.hint = '航线受阻，转向开阔处';
      return;
    }
    this.hint = chapter.courseHint;
    if (remaining > Math.max(4.6, budget + 0.2)) return;
    this.checkAt = -1;
    this.next = 0;
  }

  update(state: FlightState): number {
    const { game, enemies, story, player } = state;
    if (!story.enabled || story.prologueActive || game.autoTest || player.dead || enemies.state !== 'intermission') {
      this.next = 2;
      this.hint = '';
      return 0;
    }
    if (game.state !== 'playing' || game.pendingUpgrade) return 0;
    // A jump countdown has no wave-clear bonus.
    if (this.lastWave !== enemies.wave && enemies.waveBonus > 0) this.prepare(enemies.wave);
    if (this.chapter && enemies.stateT <= this.checkAt) this.tryLaunch(state, this.chapter);
    if (!this.active) return 0;
    let passed = 0;
    const center = this.gates[this.next];
    if (crossesGate(this.previous, player.pos, center, this.forward)) {
      passed = ++this.next;
      if (passed === 2) this.completed = this.chapter;
    } else if (player.pos.dot(this.forward) >= center.dot(this.forward)) {
      this.missed();
    }
    this.previous.copy(player.pos);
    return passed;
  }
}

// Project two reusable HUD outlines instead of adding scene nodes or stealing
// slots from the combat effect pool. The cockpit reticle stays in front.
export function createBeaconFlight(hud: HTMLElement, receive: (chapter: ChapterDef) => void) {
  const flight = new BeaconFlight();
  const layer = document.createElement('div');
  layer.className = 'flight-lane';
  layer.setAttribute('aria-hidden', 'true');
  hud.prepend(layer);
  const rings = flight.gates.map(() => {
    const ring = document.createElement('div');
    ring.className = 'flight-beacon';
    ring.hidden = true;
    layer.prepend(ring);
    return ring;
  });
  const clip = new Matrix4();
  const transform = new Matrix4();
  const scale = new Vector3(RADIUS / 50, -RADIUS / 50, 1);

  function draw(camera: RuntimeContext['camera']) {
    camera.updateMatrixWorld();
    clip.makeScale(viewWidth() / 2, -viewHeight() / 2, 1)
      .multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i];
      ring.hidden = i < flight.next;
      if (ring.hidden) continue;
      transform.compose(flight.gates[i], flight.orientation, scale).premultiply(clip);
      ring.style.transform = `matrix3d(${transform.elements.join(',')})`;
      ring.classList.toggle('next', i === flight.next);
    }
  }

  function hide() {
    for (const ring of rings) ring.hidden = true;
  }

  return {
    reset() {
      flight.reset();
      hide();
    },
    update(ctx: RuntimeContext) {
      const visible = flight.active;
      const hint = flight.hint;
      const passed = flight.update(ctx);
      if (passed) ctx.audio.tone({ f0: passed === 1 ? 660 : 990, dur: 0.14, vol: 0.08 });
      if (flight.hint && hint !== flight.hint) {
        ctx.hud.banner(`可选航标 · 清场 +${ctx.enemies.waveBonus}`, flight.hint, 1.8, true);
      }
      if (passed === 1) ctx.hud.banner('航标 1/2', '再穿过前方的光圈', 1.4, true);
      if (passed === 2) {
        receive(flight.chapter!);
        ctx.hud.banner('航标 2/2 · 收到留言', '回到章节跳转查看', 1.6, true);
      }
      if (flight.active) draw(ctx.camera);
      else if (visible) hide();
    },
  };
}
