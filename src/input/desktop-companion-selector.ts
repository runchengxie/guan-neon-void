import {
  companionConceptLabel,
  getCompanionModePresentation,
} from '../companions/companion-identity.js';
import { COMPANION_MODE_ORDER, COMPANION_MODE_SPECS, nextCompanionMode } from '../companions/companion-modes.js';
import { t } from '../i18n.js';
import type { RuntimeContext } from '../types/runtime.js';
import type { CompanionMode } from '../types/settings.js';
import { portraitPath } from '../ui/portrait-path.js';

interface CompanionDesktopSettings {
  companionMode?: CompanionMode;
}

// Holding F opens the picker instead of cycling. Same delay the touch AI button
// uses before expanding its radial menu, so both control schemes share muscle
// memory: quick press = next incarnation, hold = explicit choice.
const HOLD_DELAY = 0.32;

const MODE_KEY_TO_MODE: Record<string, CompanionMode | undefined> = {
  Digit1: 'assault',
  Digit2: 'repair',
  Digit3: 'salvage',
};

export class DesktopCompanionSelector {
  private ctx: RuntimeContext;
  private doc: Document;
  private settings: CompanionDesktopSettings;
  private onMode: (mode: CompanionMode) => void;
  chip!: HTMLButtonElement;
  portrait!: HTMLSpanElement;
  label!: HTMLSpanElement;
  menu!: HTMLDivElement;
  options: Partial<Record<CompanionMode, HTMLButtonElement>>;
  private keyFDown: boolean;
  private holdT: number;
  private menuOpen: boolean;
  private highlight: CompanionMode;
  private skillHint: HTMLElement | null;
  private handlers: {
    keydown: (event: KeyboardEvent) => void;
    keyup: (event: KeyboardEvent) => void;
    blur: () => void;
  };

  constructor(
    ctx: RuntimeContext,
    doc: Document,
    settings: CompanionDesktopSettings,
    onMode: (mode: CompanionMode) => void,
  ) {
    this.ctx = ctx;
    this.doc = doc;
    this.settings = settings;
    this.onMode = onMode;
    this.options = {};
    this.keyFDown = false;
    this.holdT = 0;
    this.menuOpen = false;
    this.highlight = 'assault';
    this.skillHint = null;

    this.handlers = {
      keydown: (event) => {
        // Node-based unit tests have no DOM globals; only skip when the browser
        // classes actually exist and the focus is inside a text field.
        const typing = typeof HTMLInputElement !== 'undefined'
          && (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement);
        if (typing || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
        if (event.code === 'KeyF' && !event.repeat && !this.keyFDown) {
          this.startPress(event);
          return;
        }
        if (!this.menuOpen) return;
        if (event.code === 'Escape') {
          event.preventDefault();
          this.closeMenu();
        } else if (event.code === 'Enter' || event.code === 'Space') {
          event.preventDefault();
          this.swallowInputKey(event.code);
          this.choose(this.highlight);
          this.closeMenu();
        } else if (event.code === 'ArrowUp' || event.code === 'ArrowDown'
          || event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
          event.preventDefault();
          this.highlight = nextCompanionMode(this.highlight);
          this.syncMenuHighlight();
        } else {
          const direct = MODE_KEY_TO_MODE[event.code];
          if (direct) {
            event.preventDefault();
            this.swallowInputKey(event.code);
            this.choose(direct);
            this.closeMenu();
          }
        }
      },
      keyup: (event) => {
        if (event.code !== 'KeyF' || !this.keyFDown) return;
        this.keyFDown = false;
        this.holdT = 0;
        // A hold that opened the picker keeps it open until an explicit choice;
        // only a quick tap counts as "cycle to the next incarnation".
        if (this.menuOpen || !this.hasCompanionSession()) return;
        this.choose(nextCompanionMode(this.currentMode()));
      },
      blur: () => this.closeMenu(),
    };

    window.addEventListener('keydown', this.handlers.keydown);
    window.addEventListener('keyup', this.handlers.keyup);
    window.addEventListener('blur', this.handlers.blur);
  }

  private startPress(event: KeyboardEvent) {
    if (this.ctx.game.state !== 'playing') return;
    if (!this.hasCompanionSession()) {
      this.ctx.hud.toast(t('flight.solo'));
      return;
    }
    this.keyFDown = true;
    this.holdT = 0;
    event.preventDefault();
  }

  // The picker consumes keys that are also live game controls (weapon digits,
  // dash Space, Enter). The game's Input listener already ran by the time we
  // see the event, so drop the code from its sets to stop the frame from
  // acting on it while the picker is open.
  private swallowInputKey(code: string): void {
    this.ctx.input?.justKeys?.delete(code);
    this.ctx.input?.keys?.delete(code);
  }

  build(root: HTMLElement): void {
    this.chip = this.doc.createElement('button');
    this.chip.type = 'button';
    this.chip.id = 'desk-ai';
    this.chip.className = 'desk-ai';
    this.chip.setAttribute('aria-label', t('radio.companion.switch', { presets: companionConceptLabel() }));
    this.portrait = this.doc.createElement('span');
    this.portrait.className = 'desk-ai-portrait';
    this.label = this.doc.createElement('span');
    this.label.className = 'desk-ai-label';
    const key = this.doc.createElement('kbd');
    key.className = 'desk-ai-key';
    key.textContent = 'F';
    this.chip.append(this.portrait, this.label, key);
    this.chip.addEventListener('click', () => {
      if (!this.hasCompanionSession() || this.menuOpen) return;
      this.choose(nextCompanionMode(this.currentMode()));
    });
    this.chip.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      if (!this.hasCompanionSession()) return;
      this.openMenu();
    });
    root.appendChild(this.chip);

    // Static hint in the in-game skill bar (SPACE 闪避 / C 热诱 / R 新星 / F 僚机).
    // Hidden while no companion session is active; the whole bar is hidden in
    // touch mode by CSS, so this hint only shows for keyboard/mouse players.
    this.skillHint = this.doc.getElementById('skill-companion');

    this.menu = this.doc.createElement('div');
    this.menu.id = 'desk-ai-menu';
    this.menu.className = 'desk-ai-menu hidden';
    for (const mode of COMPANION_MODE_ORDER) this.addOption(mode);
    root.appendChild(this.menu);
    this.syncUi();
  }

  private addOption(mode: CompanionMode): void {
    const presentation = getCompanionModePresentation(mode);
    const option = this.doc.createElement('button');
    option.type = 'button';
    option.className = `desk-ai-option desk-ai-${mode}`;
    option.dataset.mode = mode;
    option.setAttribute('aria-label', presentation.nameplate);
    const portrait = this.doc.createElement('span');
    portrait.className = 'desk-ai-option-portrait';
    portrait.style.backgroundImage = `url("${portraitPath(presentation.portrait)}")`;
    const name = this.doc.createElement('span');
    name.className = 'desk-ai-option-name';
    name.textContent = presentation.optionLabel;
    const hint = this.doc.createElement('kbd');
    hint.className = 'desk-ai-option-key';
    hint.textContent = String(COMPANION_MODE_ORDER.indexOf(mode) + 1);
    hint.setAttribute('aria-hidden', 'true');
    option.append(portrait, name, hint);
    option.addEventListener('click', () => {
      this.choose(mode);
      this.closeMenu();
    });
    this.options[mode] = option;
    this.menu.appendChild(option);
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
    this.menuOpen = true;
    this.highlight = this.currentMode();
    this.menu.classList.remove('hidden');
    this.syncMenuHighlight();
  }

  private closeMenu(): void {
    // A digit or tap can confirm while F is still held.
    this.keyFDown = false;
    this.holdT = 0;
    this.menuOpen = false;
    this.menu?.classList.add('hidden');
    for (const mode of COMPANION_MODE_ORDER) {
      this.options[mode]?.classList.remove('hovered');
    }
  }

  private syncMenuHighlight(): void {
    for (const mode of COMPANION_MODE_ORDER) {
      this.options[mode]?.classList.toggle('hovered', mode === this.highlight);
    }
  }

  private syncUi(): void {
    if (!this.chip) return;
    const mode = this.currentMode();
    const spec = COMPANION_MODE_SPECS[mode];
    const presentation = getCompanionModePresentation(mode);
    this.chip.dataset.mode = mode;
    this.chip.style.setProperty('--ai-color', `#${spec.color.toString(16).padStart(6, '0')}`);
    this.portrait.style.backgroundImage = `url("${portraitPath(presentation.portrait)}")`;
    this.label.textContent = presentation.optionLabel;
    this.chip.title = t('radio.companion.desktop', { name: presentation.nameplate });
    for (const optionMode of COMPANION_MODE_ORDER) {
      this.options[optionMode]?.classList.toggle('active', optionMode === mode);
    }
  }

  update(dt: number): void {
    const available = this.hasCompanionSession();
    this.chip?.classList.toggle('hidden', !available);
    this.skillHint?.classList.toggle('hidden', !available);
    if (!available) {
      if (this.keyFDown || this.menuOpen) this.closeMenu();
      return;
    }
    if (this.keyFDown && !this.menuOpen) {
      this.holdT += dt;
      if (this.holdT >= HOLD_DELAY) this.openMenu();
    }
    this.syncUi();
  }

  reset(): void {
    this.closeMenu();
  }

  destroy(): void {
    window.removeEventListener('keydown', this.handlers.keydown);
    window.removeEventListener('keyup', this.handlers.keyup);
    window.removeEventListener('blur', this.handlers.blur);
    this.reset();
  }

  get isOpen(): boolean {
    return this.menuOpen;
  }

  get gameplayTimeScale(): number {
    return this.menuOpen ? 0.4 : 1;
  }
}
