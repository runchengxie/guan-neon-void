/**
 * Neon UI cursor.
 *
 * Gameplay hides the native cursor (pointer lock) and draws its own crosshair
 * on the canvas, so only the unlocked UI screens show a system arrow. This
 * module replaces that arrow with a glowing neon reticle that follows the
 * mouse as a DOM element — giving full control over the glow that a CSS
 * `cursor: url()` sprite can't easily match across browsers.
 *
 * Touch devices are skipped (no fine pointer), and we hide the reticle while
 * the pointer is locked so it never fights the in-game crosshair.
 */
export function setupNeonCursor(doc: Document, getLocked: () => boolean): void {
  // No fine pointer (mouse/trackpad) → keep the platform default.
  if (!window.matchMedia('(pointer: fine)').matches) return;

  const el = doc.createElement('div');
  el.id = 'neon-cursor';
  el.setAttribute('aria-hidden', 'true');
  doc.body.appendChild(el);
  // Marks the document so CSS can hide the native cursor for UI elements.
  doc.body.classList.add('neon-cursor-on');

  // Interactive targets get the smaller magenta "hot" reticle.
  const interactiveSel =
    'button, a, summary, [role="button"], .neon-btn, .clickable, .up-card, .chapter-card, input, select, textarea, label';

  let shown = false;
  const show = () => {
    if (!shown) {
      shown = true;
      el.classList.add('visible');
    }
  };
  const hide = () => {
    if (shown) {
      shown = false;
      el.classList.remove('visible');
    }
  };

  doc.addEventListener('mousemove', (e: MouseEvent) => {
    // Locked = in-game crosshair owns the pointer; stand down here.
    if (getLocked()) {
      hide();
      return;
    }
    show();
    el.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    const target = e.target as HTMLElement | null;
    el.classList.toggle('hot', !!target?.closest(interactiveSel));
  });
  doc.addEventListener('mouseleave', hide);
  window.addEventListener('blur', hide);
}
