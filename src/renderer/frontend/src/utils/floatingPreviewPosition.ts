/** Keep floating editor previews below the actual toolbar, including UI scaling. */
export function floatingPreviewTop(anchorTop: number, height: number): number {
  const toolbar = document.querySelector('[data-preview-topbar]');
  const minimum = Math.max(8, (toolbar?.getBoundingClientRect().bottom ?? 0) + 8);
  return Math.max(minimum, Math.min(anchorTop, window.innerHeight - height - 8));
}

/** Place event previews inside the Center View, on the side facing away from the inspector. */
export function eventPreviewLeft(anchor: DOMRect, width: number, gap = 12): number {
  const centerView = document.querySelector<HTMLElement>('[data-event-preview-center-view]');
  const bounds = centerView?.getBoundingClientRect();
  // A preview can open while the center workspace is between layouts and has
  // no measurable bounds. The old fallback always put it on the left, which
  // looked like an RTL anchor before the next layout update corrected it.
  const anchorIsLeftOfCenter = bounds && bounds.width > 0
    ? anchor.left < (bounds.left + bounds.right) / 2
    : anchor.left < window.innerWidth / 2;
  const preferred = anchorIsLeftOfCenter ? anchor.right + gap : anchor.left - width - gap;
  const minimum = bounds && bounds.width > 0 ? bounds.left + 4 : 8;
  const maximum = bounds && bounds.width > 0 ? bounds.right - width - 4 : window.innerWidth - width - 8;
  return Math.max(minimum, Math.min(preferred, Math.max(minimum, maximum)));
}
