/**
 * Scroll `container` (the sidebar's own scroll area — never the page) so a
 * row is visible, centering it. No-op when it's already fully in view.
 *
 * @param top    the row's offset from the top of the container's content
 * @param height the row's height
 */
export function revealInContainer(container: HTMLElement, top: number, height: number): void {
  const viewTop = container.scrollTop;
  const viewBottom = viewTop + container.clientHeight;
  if (top >= viewTop && top + height <= viewBottom) return;
  const target = Math.max(0, top - (container.clientHeight - height) / 2);
  container.scrollTo({ top: target, behavior: "smooth" });
}

/** Offset of `el` from the top of `container`'s scrollable content. */
export function offsetWithin(container: HTMLElement, el: HTMLElement): number {
  return el.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
}
