import type { CompanionMode, TouchHand } from '../types/settings.js';

export interface TouchControlSettings {
  sensitivity: number;
  alwaysFire: boolean;
  companionMode?: CompanionMode;
  touchHand?: TouchHand;
  touchButtonScale?: number;
  touchButtonOpacity?: number;
}

export function applyTouchPreferences(doc: Document, settings: TouchControlSettings): void {
  const body = doc.body;
  body.dataset.touchHand = settings.touchHand === 'left' ? 'left' : 'right';
  body.style.setProperty('--touch-button-scale', String(settings.touchButtonScale ?? 1));
  body.style.setProperty('--touch-control-opacity', String(settings.touchButtonOpacity ?? 1));
}
