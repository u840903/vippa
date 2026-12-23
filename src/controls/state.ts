import { report } from '../core/control.js';
import { entries, hiddenRoots, internals, sectionOf } from '../core/registry.js';
import type { Container, ContainerInternals, Entry } from '../core/types.js';

/** Every value control under `section`, keyed by `Folder/…/key`, relative to `section`. */
export function walk(
  section: ContainerInternals,
  prefix = '',
  out: Map<string, Entry> = new Map(),
): Map<string, Entry> {
  for (const child of section.children) {
    const sub = sectionOf(child);
    if (sub) {
      walk(sub, `${prefix}${sub.name}/`, out);
      continue;
    }
    const entry = entries.get(child);
    if (!entry) continue;
    const path = prefix + entry.name;
    if (out.has(path)) throw new Error(`vippa: two controls share the path ${path}`);
    out.set(path, entry);
  }
  return out;
}

/** What `live()` lends the panel's own functions, by shadow root (a panel and its folders share one). */
export interface Hooks {
  /** Whether a journey is playing or paused, so Reset has something to stop. */
  playing(): boolean;
  /** Ends the journey where it is, as an interruption. */
  interrupt(): void;
  /** The text Copy all puts on the clipboard. */
  copy(): string;
}
export const hooks: WeakMap<ShadowRoot, Hooks> = new WeakMap();

export const copy = (v: unknown): unknown => (v && typeof v === 'object' ? { ...v } : v);
/** Whether `e` shows `value` now, compared as its control compares (a color by its channels). */
export const same = (e: Entry, value: unknown): boolean =>
  Object.is(e.snap(e.read()), e.snap(value));
export const changed = (e: Entry): boolean => !same(e, e.start);
/** Whether `e` differs from where `reset` would put it. */
export const moved = (e: Entry): boolean => !same(e, e.home);

/** Writes `value`, changing a color object in place, as a user edit or silently. */
export function load(e: Entry, value: unknown, user: boolean): void {
  const current = e.read();
  const next = current && typeof current === 'object' ? Object.assign(current, value) : value;
  if (user) e.commit(next);
  else e.set(next);
}

export function accepts(e: Entry, value: unknown): boolean {
  if (e.start && typeof e.start === 'object') {
    const o = value as Record<string, unknown>;
    if (!o || typeof o !== 'object' || !['r', 'g', 'b'].every((c) => typeof o[c] === 'number')) {
      return false;
    }
  } else if (value === null || typeof value !== typeof e.start) {
    return false;
  }
  try {
    return !e.accepts || !!e.accepts(value);
  } catch {
    return false;
  }
}

/** Calls `cb(value, path)` after a committed user edit to any control inside `container`. */
export function onFinishChange(
  container: Container,
  cb: (value: unknown, path: string) => void,
): () => void {
  const { finish } = internals(container);
  finish.add(cb);
  return () => finish.delete(cb);
}

/** The values that differ from the values their controls were created with, by path. */
export function changes(container: Container): Record<string, unknown> {
  return values(container, changed);
}

/** Every value inside `container`, or those `keep` accepts, by path. */
export function values(
  container: Container,
  keep?: (e: Entry) => boolean,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [path, entry] of walk(internals(container))) {
    if (!keep || keep(entry)) out[path] = copy(entry.read());
  }
  return out;
}

/**
 * Puts every control back to the value it was created with, or to the value the chosen scene
 * gave it, firing callbacks as a user edit. A playing journey ends first, where it is.
 */
export function reset(container: Container): void {
  const section = internals(container);
  hooks.get(section.root)?.interrupt();
  for (const entry of walk(section).values()) {
    if (moved(entry)) load(entry, copy(entry.home), true);
  }
}

export interface PersistOptions {
  /** Storage key. */
  key: string;
  /** Default `localStorage`. */
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
}

/**
 * Restores saved values into the controls inside `container` (without callbacks), those there now
 * and those added later, each once. Then saves the value of each control the user commits: an
 * edit's finish, a scene click (every value the scene sets) or Reset. Values set from code, by a
 * journey, or by `set()` are never saved. A saved value no control has asked for yet is kept. In a
 * panel built with `hidden`, it does nothing. Returns a function that stops restoring and saving.
 */
export function persist(container: Container, options: PersistOptions): () => void {
  const section = internals(container);
  if (hiddenRoots.has(section.root)) return () => {};
  const storage = options.storage ?? localStorage;
  let saved: unknown = null;
  try {
    saved = JSON.parse(storage.getItem(options.key) ?? 'null');
  } catch {
    // Unreadable data is ignored and overwritten on the next save.
  }
  /** Saved values whose control hasn't been added yet, by path. */
  const waiting = new Map(Object.entries(saved && typeof saved === 'object' ? saved : {}));
  /** What the user changed, by path. */
  const edited = new Map<string, unknown>();
  const known = new Map<string, Entry>();
  const restore = (entry: Entry, path: string): void => {
    known.set(path, entry);
    if (!waiting.has(path)) return;
    const value = waiting.get(path);
    waiting.delete(path);
    if (!accepts(entry, value)) return;
    load(entry, value, false);
    edited.set(path, copy(entry.read()));
  };
  for (const [path, entry] of walk(section)) restore(entry, path);
  section.arrivals.add(restore);
  // Sections that show the values (scene marks, Reset buttons) see the restored ones.
  container.refresh();
  // One save per task: `reset` commits every control, which would otherwise save each time.
  let queued = false;
  const off = onFinishChange(container, (_value, path) => {
    const entry = known.get(path);
    if (!entry) return;
    if (changed(entry)) edited.set(path, copy(entry.read()));
    else edited.delete(path);
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      try {
        const all = Object.fromEntries([...waiting, ...edited]);
        storage.setItem(options.key, JSON.stringify(all));
      } catch (error) {
        report(error);
      }
    });
  });
  return () => {
    off();
    section.arrivals.delete(restore);
  };
}
