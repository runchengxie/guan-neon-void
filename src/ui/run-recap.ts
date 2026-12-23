import type { GameSession } from '../core/game-session.js';
import { t } from '../i18n.js';
import { CHAPTERS, type ChapterDef } from '../story/chapters.js';
import { chapterAt, type RunHistory } from '../story/run-history.js';

export function addFlightOptions(grid: HTMLElement, history: RunHistory, practice: (chapter: ChapterDef) => void) {
  for (const [index, chapter] of CHAPTERS.entries()) {
    const card = grid.children[index];
    if (chapter === history.checkpoint) {
      const go = card.querySelector('button')!;
      go.textContent = t('run.resume');
      go.setAttribute('aria-label', t('run.resumeLabel', { title: chapter.title }));
      card.classList.add('checkpoint');
    }
    if (!history.canPractice(chapter)) continue;
    const button = document.createElement('button');
    button.className = 'practice-go';
    button.type = 'button';
    button.textContent = t('run.practiceButton');
    button.setAttribute('aria-label', t('run.practiceLabel', { title: chapter.title }));
    button.addEventListener('click', () => practice(chapter));
    card.append(button);
  }
}

export function defeatTip(cause: string, touch: boolean) {
  switch (cause) {
    case 'missile': return t(touch ? 'run.missileTouch' : 'run.missile');
    case 'bullet': return t(touch ? 'run.bulletTouch' : 'run.bullet');
    case 'collision': return t('run.collision');
    case 'kamikaze': return t('run.kamikaze');
    default: return t('run.unknown');
  }
}

export function showRecap(game: GameSession, won: boolean, touch: boolean) {
  const prefix = won ? 'vo' : 'go';
  const screen = document.getElementById(won ? 'victory' : 'gameover')!;
  screen.classList.toggle('practice-run', game.practice);
  const title = document.getElementById(`${prefix}-title`)!;
  const flavor = document.getElementById(`${prefix}-flavor`)!;
  flavor.dataset.original ??= flavor.textContent ?? '';
  if (game.practice) {
    title.textContent = t(won ? 'run.cleared' : 'run.practice');
    flavor.textContent = t('run.unranked');
  } else {
    title.textContent = t(won ? 'ui.victory.title' : 'ui.defeat.title');
  }
  if (won) return;
  const wave = game.deathWave;
  const chapter = chapterAt(wave);
  const recap = document.getElementById('go-recap')!;
  const tip = document.createElement('span');
  tip.textContent = defeatTip(game.deathCause, touch);
  const highlight = document.createElement('strong');
  highlight.textContent = game.bestCombo > 1
    ? t('run.streak', { count: game.bestCombo })
    : t('run.progress', { wave, kills: game.kills });
  if (game.comboTarget) recap.replaceChildren(tip);
  else recap.replaceChildren(highlight, tip);
  const retry = document.getElementById('btn-checkpoint')!;
  const available = !!chapter && chapter.startWave > 1 && game.ctx.story?.enabled && !game.practice;
  retry.classList.toggle('hidden', !available);
  retry.onclick = null;
  if (available) {
    retry.textContent = t('run.restart', { code: chapter.code });
    retry.onclick = () => game.start(chapter.startWave);
  }
}
