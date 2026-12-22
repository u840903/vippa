import { adopt } from '../core/styles.js';
import type { Child, ContainerInternals, Panel } from '../core/types.js';
import { internals, names, sectionOf } from '../core/types.js';

const CSS = `/*rg:search*/.rg-fixed>.rg-search{position:sticky;top:var(--hh);z-index:1}
.rg-search{position:relative;display:flex;padding:0 12px 10px;background:var(--hd)}
.rg-search input{padding-left:24px}
.rg-search::before,.rg-search::after{content:"";position:absolute;border:solid var(--mu);pointer-events:none}
.rg-search::before{left:20px;top:6px;width:6px;height:6px;border-width:1.5px;border-radius:50%}
.rg-search::after{left:28px;top:15px;width:3px;border-width:1.5px 0 0;rotate:45deg}
.rg-empty{padding:0 12px 10px;color:var(--mu)}`;

export interface Search {
  readonly element: HTMLElement;
  dispose(): void;
}

/**
 * Adds a search field under the panel title. It filters rows by label, property name and the
 * titles of the folders around them; every word must match. Escape clears it.
 */
export function search(panel: Panel): Search {
  const section = internals(panel);
  const { root, body } = section;
  adopt(root, 'search', CSS);
  const bar = document.createElement('div');
  bar.className = 'rg-search';
  const field = document.createElement('input');
  field.type = 'search';
  field.setAttribute('aria-label', 'Search controls');
  bar.append(field);
  const empty = document.createElement('div');
  empty.className = 'rg-empty';
  empty.textContent = 'No matching controls';
  empty.hidden = true;
  body.before(bar);
  body.after(empty);
  /** Folders opened by the search, with the state to restore when it is cleared. */
  const opened = new Map<HTMLDetailsElement, boolean>();

  /**
   * Shows the rows in `sec` whose text, with `path` (the folder titles above), has every term.
   * Returns how many are shown. `typed`: the query changed, so matching folders open.
   */
  const visit = (
    sec: ContainerInternals,
    path: string,
    terms: string[],
    typed: boolean,
  ): number => {
    let shown = 0;
    for (const row of sec.body.children as HTMLCollectionOf<HTMLElement>) {
      if (row.classList.contains('rg-divider')) {
        row.hidden = terms.length > 0;
      } else if (row.classList.contains('rg-row')) {
        const text = `${path} ${names.get(row) ?? ''}`.toLowerCase();
        row.hidden = !terms.every((t) => text.includes(t));
        if (!row.hidden) shown++;
      } else if (row.classList.contains('rg-note')) {
        // Notes describe the rows around them, so they step aside in a search.
        row.hidden = terms.length > 0;
      }
    }
    for (const child of sec.children) {
      const sub = sectionOf(child);
      if (!sub) continue;
      const details = sub.body.parentElement as HTMLDetailsElement;
      const n = visit(sub, `${path} ${sub.name}`, terms, typed);
      details.hidden = terms.length > 0 && n === 0;
      shown += n;
      if (!typed) continue;
      if (terms.length > 0) {
        if (!opened.has(details)) opened.set(details, details.open);
        details.open = true;
      } else if (opened.has(details)) {
        details.open = opened.get(details) as boolean;
      }
    }
    return shown;
  };

  const filter = (typed = false): void => {
    field.placeholder = `Search ${body.querySelectorAll('.rg-row:not(.rg-divider)').length} controls`;
    const terms = field.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const shown = visit(section, '', terms, typed);
    if (typed && terms.length === 0) opened.clear();
    empty.hidden = shown > 0 || terms.length === 0;
  };

  const ac = new AbortController();
  const signal = AbortSignal.any([ac.signal, section.signal]);
  field.addEventListener('input', () => filter(true), { signal });
  field.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && field.value) {
        field.value = '';
        filter(true);
      }
    },
    { signal },
  );
  // Rows and folders added later are counted and filtered too. Header buttons don't count.
  const observer = new MutationObserver((records) => {
    if (records.some((r) => !(r.target as Element).closest('summary'))) filter();
  });
  observer.observe(body, { childList: true, subtree: true });
  filter();

  const child: Child = { refresh() {}, dispose: () => handle.dispose() };
  const handle: Search = {
    element: bar,
    dispose() {
      ac.abort();
      observer.disconnect();
      field.value = '';
      filter(true);
      bar.remove();
      empty.remove();
      section.children.delete(child);
    },
  };
  section.children.add(child);
  return handle;
}
