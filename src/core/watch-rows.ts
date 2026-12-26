/**
 * Calls `changed` when rows or sections under `body` are added or removed, and returns what stops
 * it. New text (a readout's, every frame) and changes inside a section's header (its Copy and Reset
 * buttons) don't count.
 */
export function watchRows(body: HTMLElement, changed: () => void): () => void {
  const isElement = (n: Node): boolean => n instanceof Element;
  const observer = new MutationObserver((records) => {
    if (
      records.some(
        (r) =>
          ([...r.addedNodes].some(isElement) || [...r.removedNodes].some(isElement)) &&
          !(r.target as Element).closest('summary'),
      )
    )
      changed();
  });
  observer.observe(body, { childList: true, subtree: true });
  return () => observer.disconnect();
}
