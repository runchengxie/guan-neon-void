import {
  companionConceptLabel,
  companionIdentityFromRuntime,
  getCompanionModePresentation,
} from './companion-identity.js';
import { COMPANION_MODE_ORDER, COMPANION_MODE_SPECS, nextCompanionMode } from './companion-modes.js';
import type { RuntimeContext } from './types/runtime.js';
import type { CompanionMode } from './types/settings.js';

export interface CompanionTouchSettings {
  companionMode?: CompanionMode;
}

const HOLD_DELAY = 0.32;
const REPAIR_COOLDOWN = 38;

export class TouchCompanionSelector {
  private ctx: RuntimeContext;
  private doc: Document;
  private settings: CompanionTouchSettings;
  private onMode: (mode: CompanionMode) => void;
  button!: HTMLButtonElement;
  portrait!: HTMLSpanElement;
  label!: HTMLSpanElement;
  menu!: HTMLDivElement;
  options: Partial<Record<CompanionMode, HTMLButtonElement>>;
  private pointerId: number | null;
  private holdT: number;
  private pointerX: number;
  private pointerY: number;
  private menuOpen: boolean;

  constructor(
    ctx: RuntimeContext,
    doc: Document,
    settings: CompanionTouchSettings,
    onMode: (mode: CompanionMode) => void,
  ) {
    this.ctx = ctx;
    this.doc = doc;
    this.settings = settings;
    this.onMode = onMode;
    this.options = {};
    this.pointerId = null;
    this.holdT = 0;
    this.pointerX = 0;
    this.pointerY = 0;
    this.menuOpen = false;
  }

  build(root: HTMLDivElement, cluster: HTMLDivElement): void {
    this.button = this.doc.createElement('button');
    this.button.type = 'button';
    this.button.id = 'touch-ai';
    this.button.className = 'touch-btn touch-ai';
    const identity = companionIdentityFromRuntime(this.ctx.runtime);
    this.button.setAttribute('aria-label', `切换${companionConceptLabel(identity)}`);
    this.portrait = this.doc.createElement('span');
    this.portrait.className = 'touch-ai-portrait';
    this.label = this.doc.createElement('span');
    this.label.className = 'touch-ai-label';
    this.button.append(this.portrait, this.label);
    this.bindButton();
    cluster.appendChild(this.button);

    this.menu = this.doc.createElement('div');
    this.menu.id = 'touch-ai-menu';
    this.menu.className = 'touch-ai-menu hidden';
    for (const mode of COMPANION_MODE_ORDER) this.addOption(mode);
    root.appendChild(this.menu);
    this.syncUi();
  }

  private addOption(mode: CompanionMode): void {
    const presentation = getCompanionModePresentation(mode, companionIdentityFromRuntime(this.ctx.runtime));
    const option = this.doc.createElement('button');
    option.type = 'button';
    option.className = `touch-ai-option touch-ai-${mode}`;
    option.dataset.mode = mode;
    option.style.backgroundImage = `url("${presentation.portrait}")`;
    option.setAttribute('aria-label', `${presentation.optionLabel} ${presentation.persona}`);
    const label = this.doc.createElement('span');
    label.textContent = `${presentation.persona}·${presentation.modeLabel}`;
    option.appendChild(label);
    option.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.choose(mode);
      this.closeMenu();
    });
    this.options[mode] = option;
    this.menu.appendChild(option);
  }

  private bindButton(): void {
    this.button.addEventListener('pointerdown', (event) => {
      if (!this.hasCompanionSession()) return;
      event.preventDefault();
      this.pointerId = event.pointerId;
      this.holdT = 0;
      this.pointerX = event.clientX;
      this.pointerY = event.clientY;
      try {
        this.button.setPointerCapture?.(event.pointerId);
      } catch {
        // Synthetic pointer events and older WebViews may not support capture.
      }
      this.button.classList.add('held');
    });
    this.button.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.pointerId) return;
      this.pointerX = event.clientX;
      this.pointerY = event.clientY;
      if (this.menuOpen) this.updateDragSelection();
    });
    this.button.addEventListener('pointerup', (event) => {
      if (event.pointerId !== this.pointerId) return;
      const wasOpen = this.menuOpen;
      const draggedMode = wasOpen ? this.findDraggedMode() : null;
      this.finishPointer(event.pointerId);
      if (draggedMode) {
        this.choose(draggedMode);
        this.closeMenu();
      } else if (!wasOpen) {
        this.choose(nextCompanionMode(this.currentMode()));
      }
    });
    this.button.addEventListener('pointercancel', (event) => {
      if (event.pointerId !== this.pointerId) return;
      this.finishPointer(event.pointerId);
      this.closeMenu();
    });
  }

  private finishPointer(id: number): void {
    this.pointerId = null;
    this.holdT = 0;
    this.button.classList.remove('held');
    try {
      this.button.releasePointerCapture?.(id);
    } catch {
      // The pointer may already have been released by the browser.
    }
  }

  private currentMode(): CompanionMode {
    const companion = this.ctx.companion;
    if (this.hasCompanionSession() && companion?.mode) return companion.mode;
    return this.settings.companionMode ?? this.ctx.settings?.companionMode ?? 'assault';
  }

  private hasCompanionSession(): boolean {
    const companion = this.ctx.companion;
    return this.ctx.game.state === 'playing'
      && (!!this.ctx.story?.enabled || !!companion && (companion.alive || companion.respawnT > 0));
  }

  private choose(mode: CompanionMode): void {
    const companion = this.ctx.companion;
    // During combat the live Companion instance is authoritative. Apply the runtime
    // switch before persisting UI settings so a stale saved value cannot suppress
    // hot swap through main.ts's equality guard.
    if (this.hasCompanionSession() && companion?.mode !== mode) {
      companion?.setMode?.(mode, { announce: true });
    }
    this.onMode(mode);
    if (this.settings.companionMode !== undefined && this.settings.companionMode !== mode) {
      this.settings.companionMode = mode;
    }
    this.syncUi();
  }

  private openMenu(): void {
    if (this.menuOpen) return;
    const rect = this.button.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    this.menu.style.left = `${centerX}px`;
    this.menu.style.top = `${centerY}px`;
    this.menu.classList.toggle('opens-up', centerY > globalThis.innerHeight * 0.55);
    this.menu.classList.remove('hidden');
    this.menuOpen = true;
    this.updateDragSelection();
  }

  private closeMenu(): void {
    this.menuOpen = false;
    this.menu?.classList.add('hidden');
    for (const option of Object.values(this.options)) option?.classList.remove('hovered');
  }

  private findDraggedMode(): CompanionMode | null {
    let selected: CompanionMode | null = null;
    let best = 56 * 56;
    for (const mode of COMPANION_MODE_ORDER) {
      const option = this.options[mode];
      if (!option) continue;
      const rect = option.getBoundingClientRect();
      const dx = this.pointerX - (rect.left + rect.width / 2);
      const dy = this.pointerY - (rect.top + rect.height / 2);
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq < best) {
        best = distanceSq;
        selected = mode;
      }
    }
    return selected;
  }

  private updateDragSelection(): void {
    const selected = this.findDraggedMode();
    for (const mode of COMPANION_MODE_ORDER) {
      this.options[mode]?.classList.toggle('hovered', mode === selected);
    }
  }

  private syncUi(): void {
    if (!this.button) return;
    const mode = this.currentMode();
    const spec = COMPANION_MODE_SPECS[mode];
    const presentation = getCompanionModePresentation(mode, companionIdentityFromRuntime(this.ctx.runtime));
    this.button.dataset.mode = mode;
    this.button.style.setProperty('--ai-color', `#${spec.color.toString(16).padStart(6, '0')}`);
    this.portrait.style.backgroundImage = `url("${presentation.portrait}")`;
    this.label.textContent = presentation.optionLabel;
    this.button.title = `${presentation.nameplate}（轻触轮换，长按选择）`;
    for (const optionMode of COMPANION_MODE_ORDER) {
      this.options[optionMode]?.classList.toggle('active', optionMode === mode);
    }
  }

  update(dt: number): void {
    const available = this.hasCompanionSession();
    this.button?.classList.toggle('hidden', !available);
    if (!available) {
      if (this.pointerId !== null) this.finishPointer(this.pointerId);
      if (this.menuOpen) this.closeMenu();
      return;
    }
    if (this.pointerId !== null && !this.menuOpen) {
      this.holdT += dt;
      if (this.holdT >= HOLD_DELAY) this.openMenu();
    }
    this.syncUi();
    const ready = this.currentMode() === 'repair'
      ? Math.min(Math.max(1 - (this.ctx.companion?.repairT ?? 0) / REPAIR_COOLDOWN, 0), 1)
      : 1;
    this.button?.style.setProperty('--ai-ready-angle', `${ready * 360}deg`);
  }

  reset(): void {
    this.pointerId = null;
    this.holdT = 0;
    this.button?.classList.remove('held');
    this.closeMenu();
  }

  get gameplayTimeScale(): number {
    return this.menuOpen ? 0.4 : 1;
  }
}
