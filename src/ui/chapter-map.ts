import { t } from '../i18n.js';
import { BOSS_KINDS } from '../models/ships.js';
import { CHAPTERS, type ChapterDef } from '../story/chapters.js';

// Only the chapter ID is persisted. The actual text comes from the game.
export function createChapterNotes(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  const received = new Set<string>();
  const key = (chapter: ChapterDef) => `neonvoid.routeNote.${chapter.id}`;
  return {
    receive(chapter: ChapterDef) {
      received.add(chapter.id);
      try { storage.setItem(key(chapter), '1'); } catch { /* Keep this session's copy. */ }
    },
    has(chapter: ChapterDef) {
      if (received.has(chapter.id)) return true;
      try { return storage.getItem(key(chapter)) === '1'; } catch { return false; }
    },
  };
}

export function showChapterMap(grid: HTMLElement, notes: ReturnType<typeof createChapterNotes>, start: (wave: number) => void) {
  grid.replaceChildren();
  let count = 0;
  for (const ch of CHAPTERS) {
    const card = document.createElement('article');
    card.className = 'chapter-card';
    card.innerHTML =
      `<img class="chapter-photo" alt="" src="./chapters/${ch.id}.webp">` +
      `<h3 class="chapter-title">${ch.title}</h3>` +
      `<span class="chapter-blurb">${ch.blurb}</span>` +
      `<div class="chapter-action">` +
        `<span class="chapter-preview">${t('radio.chapter.waves', { start: ch.startWave, end: ch.endWave })}` +
          `<span class="chapter-boss">${BOSS_KINDS[ch.bossKind].name}</span></span>` +
        `<button type="button" class="chapter-go">${t('radio.chapter.enter')}</button></div>`;
    const note = document.createElement('p');
    note.className = 'chapter-note';
    const collected = notes.has(ch);
    if (collected) count++;
    note.classList.toggle('received', collected);
    note.textContent = collected ? ch.note : ch.courseHint;
    card.insertBefore(note, card.lastElementChild);
    const go = card.querySelector('.chapter-go')!;
    go.setAttribute('aria-label', t('radio.chapter.enterLabel', { title: ch.title }));
    go.addEventListener('click', () => start(ch.startWave));
    grid.appendChild(card);
  }
  document.getElementById('chapter-count')!.textContent = t('radio.chapter.notes', { count, total: CHAPTERS.length });
  grid.scrollTop = 0;
}
