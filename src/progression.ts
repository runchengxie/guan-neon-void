// Meta progression: every run's score accumulates into a lifetime total that
// unlocks ships and skins. Pure functions only - the caller owns storage IO
// timing and UI side effects.

type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
} | null | undefined;

// Shape produced by normalizeMeta / loadMeta and consumed by every meta
// function below. normalizeMeta collapses all stored input down to a single
// lifetime total, so this is the full runtime shape.
interface MetaState {
  totalScore: number;
}

export const META_KEY = 'neonvoid.meta';

// Debug bypass also opens skins. The ship trial leaves skin progress alone.
export const UNLOCK_ALL = false;
export const FREE_SHIP_TRIAL = true;

// Keep the original thresholds for when the trial ends.
export const SHIP_UNLOCKS: Record<string, number> = {
  interceptor: 0,
  striker: 6000,
  phantom: 30000,
};
const activeShipUnlocks: Record<string, number> = FREE_SHIP_TRIAL ? {} : SHIP_UNLOCKS;

export const SKIN_UNLOCKS: Record<string, number> = {
  cyan: 0,
  magenta: 0,
  green: 0,
  orange: 0,
  violet: 0,
  white: 0,
  gold: 3000,
  crimson: 20000,
  sakura: 60000,
};

export function normalizeMeta(raw: unknown): MetaState {
  const src: Partial<MetaState> =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Partial<MetaState>) : {};
  const total = Number(src.totalScore);
  return { totalScore: Number.isFinite(total) && total > 0 ? Math.floor(total) : 0 };
}

// legacyHighScore: veterans who played before meta progression existed keep
// their best run as starting lifetime score, so nothing they already used
// suddenly locks up.
export function loadMeta(storage: KeyValueStore, { legacyHighScore = 0 }: { legacyHighScore?: number } = {}): MetaState {
  try {
    const raw = storage?.getItem(META_KEY);
    if (raw) return normalizeMeta(JSON.parse(raw));
  } catch {
    // storage unavailable or corrupted - fall through to migration default
  }
  return normalizeMeta({ totalScore: legacyHighScore });
}

export function saveMeta(storage: KeyValueStore, meta: MetaState): void {
  try {
    storage?.setItem(META_KEY, JSON.stringify(normalizeMeta(meta)));
  } catch {
    // storage unavailable - progression simply won't persist
  }
}

export function addRunScore(meta: MetaState, score: unknown): MetaState {
  const s = Number(score);
  const gained = Number.isFinite(s) && s > 0 ? Math.floor(s) : 0;
  return { totalScore: normalizeMeta(meta).totalScore + gained };
}

export function shipUnlockThreshold(shipId: string): number {
  return activeShipUnlocks[shipId] ?? 0;
}

export function skinUnlockThreshold(skinId: string): number {
  return SKIN_UNLOCKS[skinId] ?? 0;
}

export function isShipUnlocked(shipId: string, totalScore: number): boolean {
  if (UNLOCK_ALL) return true;
  return totalScore >= shipUnlockThreshold(shipId);
}

export function isSkinUnlocked(skinId: string, totalScore: number): boolean {
  if (UNLOCK_ALL) return true;
  return totalScore >= skinUnlockThreshold(skinId);
}

// Progress toward one threshold, for lock badges and progress hints.
export function unlockProgress(threshold: number, totalScore: number): { unlocked: boolean; remaining: number; ratio: number } {
  const total = Math.max(0, Math.floor(totalScore) || 0);
  if (threshold <= 0 || total >= threshold) {
    return { unlocked: true, remaining: 0, ratio: 1 };
  }
  return {
    unlocked: false,
    remaining: threshold - total,
    ratio: total / threshold,
  };
}

// Everything that flips from locked to unlocked between two lifetime totals
// (used for "new unlock" toasts after a run).
export function newlyUnlocked(beforeTotal: number, afterTotal: number): Array<{ kind: 'ship' | 'skin'; id: string }> {
  const result: Array<{ kind: 'ship' | 'skin'; id: string }> = [];
  for (const [id, threshold] of Object.entries(activeShipUnlocks)) {
    if (threshold > 0 && beforeTotal < threshold && afterTotal >= threshold) {
      result.push({ kind: 'ship', id });
    }
  }
  for (const [id, threshold] of Object.entries(SKIN_UNLOCKS)) {
    if (threshold > 0 && beforeTotal < threshold && afterTotal >= threshold) {
      result.push({ kind: 'skin', id });
    }
  }
  return result;
}

// The next still-locked ship or skin (smallest threshold above the current
// total), or null once everything is unlocked. Drives the persistent
// "next unlock" hint on the hangar so the meta loop stays visible.
export function nextUnlock(totalScore: number): { kind: 'ship' | 'skin'; id: string; threshold: number } | null {
  let best: { kind: 'ship' | 'skin'; id: string; threshold: number } | null = null;
  const consider = (kind: 'ship' | 'skin', map: Record<string, number>) => {
    for (const [id, threshold] of Object.entries(map)) {
      if (threshold <= 0 || totalScore >= threshold) continue;
      if (!best || threshold < best.threshold) {
        best = { kind, id, threshold };
      }
    }
  };
  consider('ship', activeShipUnlocks);
  consider('skin', SKIN_UNLOCKS);
  return best;
}
