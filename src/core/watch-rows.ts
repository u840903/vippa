/**
 * Calls `changed` when rows or sections under `body` are added or removed, and returns what stops
 * it. Changes inside a section's header (its Copy and Reset buttons) don't count.
 */
export function watchRows(body: HTMLElement, changed: () => void): () => void {
  const observer = new MutationObserver((records) => {
    if (records.some((r) => !(r.target as Element).closest('summary'))) changed();
  });
  observer.observe(body, { childList: true, subtree: true });
  return () => observer.disconnect();
}
