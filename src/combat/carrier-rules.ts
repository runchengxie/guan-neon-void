export type CarrierMode = 'laser' | 'missile' | 'barrage';

interface Point { x: number; y: number; z: number }
interface Contact {
  active: boolean;
  tutorial?: boolean;
  hp: number;
  spawnT: number;
  isBoss: boolean;
  pos: Point;
}

export function live(e: Contact) {
  return e.active && !e.tutorial && e.hp > 0 && e.spawnT <= 0.15;
}

export function escortThreat(e: Contact) {
  return !e.isBoss && live(e);
}

// Lower is better. Even the pilot's lock must be inside the preview margin.
export function targetRank(p: Point, locked: boolean) {
  if (!(Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95 && Math.abs(p.z) < 1)) return Infinity;
  return locked ? -1 : p.x ** 2 + p.y ** 2;
}

function distanceSq(a: Point, b: Point) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
}

export function inBarrage(e: Contact, center: Point) {
  return live(e) && distanceSq(e.pos, center) < 85 ** 2;
}

export function carrierMode(mark: Contact, visibleCount: number, contacts: readonly Contact[]): CarrierMode {
  if (mark.isBoss || visibleCount < 2) return 'laser';
  // Once several contacts are visible, count everyone in the actual blast area.
  for (const e of contacts) {
    if (e !== mark && inBarrage(e, mark.pos)) return 'barrage';
  }
  return 'missile';
}

export function suppressionDamage(e: Contact, pilot: Point) {
  if (!escortThreat(e) || e.hp <= 1 || distanceSq(e.pos, pilot) > 420 ** 2) return 0;
  return Math.min(5, e.hp - 1);
}
