// Shared visual-viewport helper.
//
// On mobile web the browser's address bar / home indicator occupies part of
// the screen. `window.innerWidth/innerHeight` report the LAYOUT viewport
// (address bar included), while `window.visualViewport` reports the true
// VISIBLE area (address bar excluded). The render pipeline sizes the canvas to
// the visual viewport, so any screen-space projection that used raw
// innerWidth/innerHeight would drift when the bar is showing. This helper lets
// HUD projection reuse the same source of truth.
export function viewWidth(): number {
  return window.visualViewport?.width ?? window.innerWidth;
}

export function viewHeight(): number {
  return window.visualViewport?.height ?? window.innerHeight;
}

// The visual viewport (window.visualViewport) is the real on-screen area AFTER
// the browser's address bar / home indicator is excluded. On mobile web the
// address bar eats ~50-90px of height, so sizing the canvas to window.innerHeight
// leaves a gap or lets the bar overlap the HUD. We prefer the visual viewport
// when available and fall back to innerWidth/innerHeight.
export function viewSize(): { w: number; h: number } {
  const vv = window.visualViewport;
  if (vv) return { w: vv.width, h: vv.height };
  return { w: window.innerWidth, h: window.innerHeight };
}

// Wire a resize callback to BOTH the window and the visual viewport. The
// address bar sliding fires resize on every animation frame; debounce so we
// only re-layout once the bar settles instead of rebuilding render targets per
// frame. Kept here (out of createRenderPipeline) to stay under the function
// line-count gate.
export function attachViewportResize(onResize: () => void): void {
  let pending: number | undefined;
  const schedule = () => {
    if (pending !== undefined) clearTimeout(pending);
    pending = window.setTimeout(() => {
      pending = undefined;
      onResize();
    }, 120);
  };
  window.addEventListener('resize', schedule);
  // visualViewport.resize tracks the bar sliding without a window resize on
  // some mobile browsers; visualViewport.scroll covers the bar pinning the page.
  window.visualViewport?.addEventListener('resize', schedule);
  window.visualViewport?.addEventListener('scroll', schedule);
}
