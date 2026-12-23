export const roles = ['interceptor','fighter','bomber','repair','salvage','jammer'] as const;
export type Role = typeof roles[number];
export type Power = 'weapons' | 'shield' | 'hangar' | 'engines';
export type Upgrade = 'weapons' | 'shield' | 'hangar' | 'engines';
export type Skill = 'barrage' | 'repair' | 'recall' | 'emp';
export interface Point { x: number; y: number; z: number }
export interface Unit extends Point {
  id: number; kind: string; angle: number; hp: number; maxHp: number;
  boss?: number; // 1..6
  returning?: boolean;
}
export interface Shot extends Point {
  kind: 'laser'|'bullet'|'missile'|'rail'|'main'|'emp'|'blast';
  enemy: boolean; tx: number; ty: number; tz: number; life: number;
}
export interface FleetState {
  position: Point; velocity: Point;
  time: number; wave: number; status: 'running'|'lost'|'choice'|'retired';
  hull: number; maxHull: number; shield: number; maxShield: number;
  alloy: number; tech: number; capacity: number; kills: number;
  power: Record<Power, number>; upgrades: Record<Upgrade, number>;
  cooldown: Record<Skill|'main', number>;
  enemies: Unit[]; allies: Unit[]; shots: Shot[];
  target: number | null;
}
