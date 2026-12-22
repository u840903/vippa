import { folder } from '../controls/folder.js';
import { accepts, copy, load, onFinishChange, same, walk } from '../controls/state.js';
import { report } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Child, Entry, Folder, Panel } from '../core/types.js';
import { internals } from '../core/types.js';
import { fail } from './compile.js';
import type { Scene } from './types.js';

const CSS = `/*rg:scenes*/.rg-scene{display:flex;align-items:center;gap:8px;width:calc(100% - 8px);margin:0 4px;padding:6px 10px 6px 6px;border:0;border-radius:6px;background:0 0;color:var(--fg);text-align:left;cursor:pointer;transition:background .15s}
@media (hover:hover){.rg-scene:hover{background:var(--f)}}
.rg-scene:focus-visible{outline:1px solid var(--a);outline-offset:-1px}
.rg-scene>span{flex:1;display:flex;flex-direction:column;gap:1px;min-width:0}
.rg-scene b{font-weight:500}
.rg-scene small{font-size:10.5px;line-height:1.35;color:var(--mu)}
.rg-scene svg{flex:none;width:12px;height:12px;fill:none;stroke:var(--mu);stroke-width:2.3;stroke-linecap:round;stroke-linejoin:round;visibility:hidden}
.rg-scene[aria-checked=true] b,.rg-scene[aria-current=true] b{color:var(--a)}
.rg-scene[aria-checked=true] svg,.rg-scene[aria-current=true] svg{visibility:visible;stroke:var(--a)}`;

// Lucide's check icon (ISC license).
export const CHECK = 'M20 6 9 17l-5-5';

/** A row like a scene's: a button with a name, a description, and a check mark. */
export function row(parent: HTMLElement, name: string, description?: string): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'rg-scene';
  const text = document.createElement('span');
  const title = document.createElement('b');
  title.textContent = name;
  text.append(title);
  if (description) {
    const desc = document.createElement('small');
    desc.textContent = description;
    text.append(desc);
  }
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  icon.appendChild(document.createElementNS(icon.namespaceURI, 'path')).setAttribute('d', CHECK);
  el.append(text, icon);
  parent.append(el);
  return el;
}

/** Adds a row section's styles to the panel. */
export const rowStyles = (panel: Panel): void => adopt(internals(panel).root, 'scenes', CSS);

export interface SceneSection {
  readonly box: Folder | null;
  /** A user's click: ends a journey, sets the scene's values as user edits, makes it Reset's target. */
  apply(name: string): void;
  /** From code: sets the scene's values silently; nothing is saved and Reset doesn't move. */
  set(name: string): void;
  /** The scene the values match, if any. */
  matching(): string | undefined;
  /** The scene last clicked, which Reset returns to. */
  readonly chosen: string | undefined;
  /** The value `path` has under scene `name`. */
  target(name: string, path: string, entry: Entry): unknown;
  /** Whether some scene names `path`. */
  names(path: string): boolean;
  refresh(): void;
}

/**
 * The Scenes section: one row per scene. Clicking one sets every control it names to its value,
 * and every control only other scenes name back to the value it was created with, as user edits.
 * The scene the values match is checked.
 */
export function sceneSection(
  panel: Panel,
  list: Record<string, Scene>,
  options: {
    key?: string;
    storage?: Pick<Storage, 'getItem' | 'setItem'>;
    icon?: Element;
    open?: boolean;
  },
  interrupt: () => void,
): SceneSection {
  const section = internals(panel);
  const paths = walk(section);
  for (const [name, scene] of Object.entries(list)) {
    for (const [path, value] of Object.entries(scene.values)) {
      const entry = paths.get(path);
      if (!entry) fail(`scene ${name} names ${path}, which no control has`);
      if (path.startsWith('Sounds/') && !path.endsWith('/strength'))
        fail(`scene ${name} names ${path}; under Sounds/ only a strength can be set`);
      if (!accepts(entry as Entry, value))
        fail(`scene ${name} gives ${path} a value its control rejects`);
    }
  }
  const names = Object.keys(list);
  const named = new Set(Object.values(list).flatMap((scene) => Object.keys(scene.values)));
  const settable = (): [string, Entry][] => [...walk(section)].filter(([path]) => named.has(path));
  /** The value `path` has under the scene `name`: its own, or the control's starting value. */
  const target = (name: string, path: string, entry: Entry): unknown => {
    const values = list[name]?.values ?? {};
    if (!Object.hasOwn(values, path)) return entry.start;
    const value = values[path];
    const current = entry.read();
    return current && typeof current === 'object' ? { ...current, ...(value as object) } : value;
  };
  const holds = (name: string, path: string, entry: Entry): boolean =>
    same(entry, target(name, path, entry));
  const matching = (): string | undefined =>
    names.find((name) => settable().every(([path, entry]) => holds(name, path, entry)));

  const key = options.key;
  const storage = key ? (options.storage ?? localStorage) : null;
  let chosen: string | undefined;
  /** Makes `name` what Reset returns to, and remembers it. */
  const choose = (name: string): void => {
    chosen = name;
    for (const [path, entry] of walk(section)) entry.home = copy(target(name, path, entry));
    try {
      if (key) storage?.setItem(key, name);
    } catch (error) {
      report(error);
    }
  };
  const check = (name: string): void => {
    if (!Object.hasOwn(list, name)) fail(`no scene named ${name}`);
  };

  const buttons = new Map<string, HTMLButtonElement>();
  let box: Folder | null = null;
  let applying = false;
  const refresh = (): void => {
    const active = matching();
    const focusable = active ?? names[0];
    for (const [name, el] of buttons) {
      el.setAttribute('aria-checked', String(name === active));
      el.tabIndex = name === focusable ? 0 : -1;
    }
  };
  const apply = (name: string): void => {
    check(name);
    interrupt();
    // Before the values change, so listeners such as `actions` see the new Reset target.
    choose(name);
    applying = true;
    try {
      // Every value it sets is committed, even an unchanged one, so it is saved.
      for (const [path, entry] of settable()) load(entry, copy(target(name, path, entry)), true);
    } finally {
      applying = false;
    }
    refresh();
  };

  if (names.length) {
    box = folder(panel, 'Scenes', { icon: options.icon, open: options.open });
    const inner = internals(box);
    rowStyles(panel);
    inner.body.setAttribute('role', 'radiogroup');
    for (const [name, scene] of Object.entries(list)) {
      const el = row(inner.body, name, scene.description);
      el.setAttribute('role', 'radio');
      buttons.set(name, el);
      el.addEventListener('click', () => apply(name), { signal: inner.signal });
    }
    // Arrow keys move to the next or previous scene and pick it, as in a radio group.
    inner.body.addEventListener(
      'keydown',
      (e) => {
        const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        const at = [...buttons.values()].indexOf(e.target as HTMLButtonElement);
        if (!step || at < 0) return;
        e.preventDefault();
        const next = names[(at + step + names.length) % names.length] as string;
        apply(next);
        buttons.get(next)?.focus();
      },
      { signal: inner.signal },
    );
    const stop = onFinishChange(panel, () => {
      if (!applying) refresh();
    });
    const child: Child = {
      refresh,
      // Gone with its section: edits stop updating the rows, and Reset goes back to where the
      // controls started, not to the chosen scene.
      dispose() {
        stop();
        for (const entry of walk(section).values()) entry.home = copy(entry.start);
      },
    };
    inner.children.add(child);
  }
  let saved: string | null = null;
  try {
    saved = key ? (storage?.getItem(key) ?? null) : null;
  } catch {
    // Unreadable storage: no scene is chosen.
  }
  if (saved !== null && Object.hasOwn(list, saved)) choose(saved);
  refresh();

  return {
    box,
    apply,
    set(name) {
      check(name);
      interrupt();
      for (const [path, entry] of settable()) load(entry, copy(target(name, path, entry)), false);
      panel.refresh();
    },
    matching,
    get chosen() {
      return chosen;
    },
    target,
    names: (path) => named.has(path),
    refresh,
  };
}
