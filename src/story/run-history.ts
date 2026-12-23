import type { GameSession } from '../core/game-session.js';
import { CHAPTERS, type ChapterDef } from './chapters.js';

const CHECKPOINT = 'neonvoid.checkpoint';
const encounterKey = (chapter: ChapterDef) => `neonvoid.encounter.${chapter.id}`;

export function chapterAt(wave: number) {
  return CHAPTERS.find(ch => wave >= ch.startWave && wave <= ch.endWave);
}

// Keep a page-local copy when the browser blocks persistence.
export function createRunHistory(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) {
  function read(key: string) {
    try { return storage.getItem(key); } catch { return null; }
  }
  function write(key: string, value?: string) {
    try {
      if (value) storage.setItem(key, value);
      else storage.removeItem(key);
    } catch { /* The in-memory record is still usable. */ }
  }
  const saved = read(CHECKPOINT);
  let checkpoint = CHAPTERS.find(ch => ch.id === saved && ch.startWave > 1);
  const seen = new Set(CHAPTERS.filter(ch => read(encounterKey(ch)) === '1'));
  return {
    get checkpoint() { return checkpoint; },
    canPractice: (ch: ChapterDef) => seen.has(ch),
    enter(wave: number) {
      const chapter = chapterAt(wave);
      if (!chapter || chapter.startWave === 1 || chapter === checkpoint) return;
      checkpoint = chapter;
      write(CHECKPOINT, chapter.id);
    },
    encounter(kind: number) {
      const chapter = CHAPTERS.find(ch => ch.bossKind === kind);
      if (!chapter || seen.has(chapter)) return;
      seen.add(chapter);
      write(encounterKey(chapter), '1');
    },
    complete() {
      checkpoint = undefined;
      write(CHECKPOINT);
    },
  };
}

export type RunHistory = ReturnType<typeof createRunHistory>;

// Install after the story so practice never opens a campaign ending.
export function trackBossEncounters(game: GameSession, history: RunHistory) {
  const spawn = game.onBossSpawn;
  const defeated = game.onBossDefeated;
  game.onBossSpawn = (kind, name) => {
    if (game.practice) return;
    if (!game.autoTest) history.encounter(kind);
    spawn(kind, name);
  };
  game.onBossDefeated = kind => {
    if (game.practice) {
      game.pendingUpgrade = false;
      game.win();
      return;
    }
    if (!game.autoTest && game.state === 'playing' && game.ctx.story?.enabled) {
      const chapter = CHAPTERS.find(ch => ch.bossKind === kind);
      if (chapter && !chapter.isFinal) history.enter(chapter.endWave + 1);
    }
    defeated(kind);
  };
}
