const KEY = 'neonvoid.lastStoryLoss';

export type Recall = 'retry' | 'clutch' | 'streak';

export class FlightMemory {
  private lostWave = 0;
  private streak = false;
  private clutch = false;
  private pending: Recall | null = null;
  private wait = 0;

  begin(storage: Pick<Storage, 'getItem'>): void {
    this.streak = this.clutch = false;
    this.pending = null;
    this.wait = 0;
    try {
      const wave = Number(storage.getItem(KEY));
      this.lostWave = Number.isInteger(wave) && wave > 0 && wave <= 30 ? wave : 0;
    } catch { this.lostWave = 0; }
  }

  finish(storage: Pick<Storage, 'setItem'>, wave: number): void {
    if (wave < 1 || wave > 30 || !Number.isInteger(wave)) return;
    try { storage.setItem(KEY, String(wave)); } catch { /* Optional memory. */ }
  }

  enter(wave: number): void {
    this.pending = null;
    if (wave === this.lostWave) {
      this.pending = 'retry';
      this.lostWave = 0;
    }
    this.wait = 5;
  }

  kill(combo: number, hull: number): void {
    if (!this.clutch && hull > 0 && hull <= 0.2) {
      this.pending = 'clutch';
      this.clutch = true;
    } else if (!this.pending && !this.streak && combo >= 4) {
      this.pending = 'streak';
      this.streak = true;
    }
  }

  take(dt: number, busy: boolean): Recall | null {
    this.wait -= dt;
    if (busy || this.wait > 0 || !this.pending) return null;
    const line = this.pending;
    this.pending = null;
    this.wait = 12;
    return line;
  }
}
