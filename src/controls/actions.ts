import { report } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Child, Container, Panel } from '../core/types.js';
import { internals, sectionOf } from '../core/types.js';
import { hooks, moved, onFinishChange, reset, values, walk } from './state.js';

const CSS = `/*rg:actions*/.rg-undo{flex:none;height:20px;padding:0 6px;border:0;border-radius:4px;background:0 0;color:var(--mu);font-size:10.5px;font-weight:500;cursor:pointer;transition:color .15s,background .15s}
@media (hover:hover){.rg-undo:hover:not(:disabled){color:var(--fg);background:var(--f)}}
.rg-undo:disabled{opacity:.35;cursor:default}
.rg-undo.rg-done{color:var(--a)}
.rg-panel:not([open])>summary>.rg-undo{display:none}`;

const COPY = 'Copy';
const RESET = 'Reset';
const DONE = 'Copied';

export interface Actions {
  /** Updates the buttons, for values changed outside the panel. */
  refresh(): void;
  dispose(): void;
}

interface SectionButtons {
  copy: HTMLButtonElement;
  reset: HTMLButtonElement;
}

/** `owner` and every folder under it, with its path prefix (`A/B/`) relative to `owner`. */
function sections(owner: Container, prefix = '', out: [Container, string][] = []) {
  out.push([owner, prefix]);
  for (const child of internals(owner).children) {
    const sub = sectionOf(child);
    if (sub) sections(child as Container, `${prefix}${sub.name}/`, out);
  }
  return out;
}

/**
 * Adds copy and reset buttons to the header of the panel and of every section that holds
 * values. Copy puts all of that section's values on the clipboard as JSON (the panel's keyed by
 * full path, a section's by path within it); with `live()`, the panel's Copy groups them by
 * where they belong instead. Reset puts them back to where they started, or to the chosen
 * scene, and is disabled while nothing it covers has moved from there and no journey plays.
 */
export function actions(panel: Panel): Actions {
  const section = internals(panel);
  const { root, signal, body } = section;
  adopt(root, 'actions', CSS);
  const added = new Map<Container, SectionButtons>();
  let disposed = false;
  // Set while a reset commits its values, so their finish events don't each refresh.
  let resetting = false;

  /** Copies `data` (text, or anything else as JSON), then calls `show(true)` and, 1.2 s later, `show(false)`. */
  const toClipboard = async (data: unknown, show: (done: boolean) => void): Promise<number> => {
    try {
      await navigator.clipboard.writeText(
        typeof data === 'string' ? data : JSON.stringify(data, null, 2),
      );
      show(true);
      return window.setTimeout(() => show(false), 1200);
    } catch (error) {
      report(error);
      return 0;
    }
  };

  const update = (): void => {
    // One walk of the panel; each section looks for a moved path under its prefix.
    const movedPaths = [...walk(section)].filter(([, e]) => moved(e)).map(([path]) => path);
    const playing = hooks.get(root)?.playing() ?? false;
    for (const [owner, prefix] of sections(panel)) {
      let buttons = added.get(owner);
      if (!buttons) {
        const sec = internals(owner);
        if (walk(sec).size === 0) continue;
        const all = owner === panel;
        const summary = sec.body.parentElement?.querySelector(':scope>summary') as HTMLElement;
        const button = (text: string, title: string, run: () => void): HTMLButtonElement => {
          const el = document.createElement('button');
          el.type = 'button';
          el.className = 'rg-undo';
          el.textContent = text;
          el.title = title;
          el.setAttribute('aria-label', title);
          summary.append(el);
          // The buttons sit in the section header; don't toggle the section.
          el.addEventListener(
            'click',
            (e) => {
              e.preventDefault();
              run();
            },
            { signal },
          );
          return el;
        };
        let timer = 0;
        const b: SectionButtons = {
          copy: button(COPY, all ? 'Copy all values' : `Copy values in ${sec.name}`, async () => {
            clearTimeout(timer);
            const live = all ? hooks.get(root) : undefined;
            timer = await toClipboard(live ? live.copy() : values(owner), (done) => {
              b.copy.textContent = done ? DONE : COPY;
              b.copy.classList.toggle('rg-done', done);
            });
          }),
          reset: button(RESET, all ? 'Reset all' : `Reset ${sec.name}`, () => {
            resetting = true;
            try {
              reset(owner);
            } finally {
              resetting = false;
            }
            refresh();
          }),
        };
        buttons = b;
        added.set(owner, b);
      }
      // While a journey plays, Reset is a way out of it, so it stays enabled.
      buttons.reset.disabled = !playing && !movedPaths.some((p) => p.startsWith(prefix));
    }
  };
  const refresh = (): void => {
    if (disposed || resetting) return;
    try {
      update();
    } catch (error) {
      // Duplicate paths make the walk throw; report it instead of breaking every edit.
      report(error);
    }
  };

  const off = onFinishChange(panel, refresh);
  // Sections and controls added later get their buttons too. Mutations inside section
  // headers are this function's own buttons, so they don't count.
  const observer = new MutationObserver((records) => {
    if (records.some((r) => !(r.target as Element).closest('summary'))) refresh();
  });
  observer.observe(body, { childList: true, subtree: true });
  refresh();

  const child: Child = { refresh, dispose: () => handle.dispose() };
  const handle: Actions = {
    refresh,
    dispose() {
      if (disposed) return;
      disposed = true;
      off();
      observer.disconnect();
      for (const b of added.values()) {
        b.copy.remove();
        b.reset.remove();
      }
      section.children.delete(child);
    },
  };
  section.children.add(child);
  return handle;
}
