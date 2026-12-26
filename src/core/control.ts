import { unwatch, type Watched, watch } from './listen.js';
import { asides, entries, internals, names } from './registry.js';
import type { Child, Container, Control, Entry } from './types.js';

export interface RenderContext<V> {
  readonly id: string;
  readonly root: ShadowRoot;
  readonly signal: AbortSignal;
  /** The bound value when the control was created. */
  readonly initial: V;
  /** Writes `obj[key]` and fires callbacks; `final` also fires `onFinishChange`. */
  commit(value: V, final: boolean): void;
}

export interface Renderer<V> {
  update(value: V): void;
  disable(flag: boolean): void;
  isEditing(): boolean;
  /** Value used to compare for change; defaults to the value itself. */
  snapshot?(value: V): unknown;
  /** Whether a stored value can be shown (truthy, without throwing); defaults to true. */
  accepts?(value: unknown): unknown;
  /** A number control's min and max, when it has both. */
  range?: readonly [number, number];
  /** With a range: the value at a share (0 to 1) of it, on the control's steps. */
  at?(share: number): number;
  /** With a range: a value as the control's box writes it. */
  text?(value: number): string;
}

export type Render<V> = (widget: HTMLElement, ctx: RenderContext<V>) => Renderer<V>;

const counters = new WeakMap<ShadowRoot, number>();

/** Returns the next element ID for `root`: `rg-1`, `rg-2`, … */
export function nextId(root: ShadowRoot): string {
  const n = (counters.get(root) ?? 0) + 1;
  counters.set(root, n);
  return `rg-${n}`;
}

export function report(error: unknown): void {
  console.error('[vippa]', error);
}

/**
 * Appends `el`, a row that holds no value, to `parent`, and returns what removes it. An `aside`
 * (a note, a divider) steps aside while a search is typed.
 */
export function mount(parent: Container, el: HTMLElement, aside = false): () => void {
  const section = internals(parent);
  section.body.append(el);
  if (aside) asides.add(el);
  const dispose = (): void => {
    el.remove();
    section.children.delete(child);
  };
  const child: Child = { refresh() {}, dispose };
  section.children.add(child);
  return dispose;
}

/** Calls every callback with `args`; one that throws is reported and the rest still run. */
export function fire<A extends unknown[]>(callbacks: Set<(...args: A) => void>, ...args: A): void {
  for (const cb of [...callbacks]) {
    try {
      cb(...args);
    } catch (error) {
      report(error);
    }
  }
}

/** Builds a control row, mounts it in `parent`, and returns its handle. */
export function createControl<V>(
  parent: Container,
  obj: object,
  key: PropertyKey,
  kind: string,
  label: string | null,
  render: Render<V>,
  /**
   * `search`: the text search matches, by default the label and key. `stateless`: it holds no
   * value of its own (a button, a readout), so persist, Copy and Reset leave it out.
   */
  more: { search?: string; stateless?: boolean } = {},
): Control<V> {
  const parentInternals = internals(parent);
  const { root } = parentInternals;
  const target = obj as Record<PropertyKey, unknown>;
  const read = (): V => target[key] as V;
  const write = (value: V): void => {
    try {
      target[key] = value;
    } catch (error) {
      report(error);
    }
  };

  const controller = new AbortController();
  const { signal } = controller;
  const id = nextId(root);
  const row = document.createElement('div');
  row.className = 'rg-row';
  row.dataset.control = kind;
  if (label !== null) {
    const labelEl = document.createElement('label');
    labelEl.htmlFor = id;
    labelEl.textContent = labelEl.title = label;
    row.append(labelEl);
  }
  const widget = document.createElement('div');
  widget.className = 'rg-widget';
  row.append(widget);

  const name = String(key);
  const changeCbs = new Set<(value: V) => void>();
  const finishCbs = new Set<(value: V) => void>();
  const initial = read();

  // While driven: the value shown in place of the bound one, and where an edit goes.
  let driven: { value: V; edit?: (value: unknown) => void } | null = null;
  let disabled = false;
  const commit = (value: V, final: boolean): void => {
    if (driven) {
      shown = snap(value);
      driven.value = value;
      driven.edit?.(value);
      return;
    }
    write(value);
    shown = snap(value);
    fire(changeCbs, value);
    if (final) {
      const s = shown;
      if (!Object.is(s, lastFinal)) {
        lastFinal = s;
        fire(finishCbs, value);
        parentInternals.finished(value, name);
      }
    }
  };
  names.set(row, more.search ?? `${label ?? ''} ${name}`);
  const renderer = render(widget, {
    id,
    root,
    signal,
    initial,
    commit,
  });
  const snap = (value: V): unknown => (renderer.snapshot ? renderer.snapshot(value) : value);
  let shown = snap(initial);
  let lastFinal = shown;
  let pending = initial;
  renderer.update(initial);
  parentInternals.body.append(row);

  const show = (value: V): void => {
    if (driven) return;
    shown = snap(value);
    lastFinal = shown;
    renderer.update(value);
  };

  const watched: Watched = {
    row,
    isEditing: () => renderer.isEditing(),
    poll() {
      if (driven) return false;
      pending = read();
      return !Object.is(snap(pending), shown);
    },
    apply: () => show(pending),
    detached: 0,
  };

  let disposed = false;

  const handle: Control<V> = {
    element: row,
    get: read,
    set(value) {
      write(value);
      show(value);
    },
    onChange(cb) {
      changeCbs.add(cb);
      return () => changeCbs.delete(cb);
    },
    onFinishChange(cb) {
      finishCbs.add(cb);
      return () => finishCbs.delete(cb);
    },
    listen(flag = true) {
      if (flag && !disposed) watch(watched);
      else unwatch(watched);
      return handle;
    },
    refresh() {
      if (disposed || driven) return;
      const value = read();
      if (!Object.is(snap(value), shown)) show(value);
    },
    disable(flag = true) {
      disabled = flag;
      const off = flag || (driven !== null && !driven.edit);
      row.classList.toggle('rg-disabled', off);
      renderer.disable(off);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unwatch(watched);
      controller.abort();
      row.remove();
      parentInternals.children.delete(handle);
    },
  };
  parentInternals.children.add(handle);
  if (!more.stateless) {
    // Color objects are changed in place, so keep a copy of their channels.
    const start = initial && typeof initial === 'object' ? { ...initial } : initial;
    const entry: Entry = {
      name,
      label: label ?? name,
      obj,
      start,
      home: start,
      range: renderer.range,
      at: renderer.at,
      text: renderer.text,
      read,
      showing: () => (driven ? driven.value : read()),
      snap: snap as (value: unknown) => unknown,
      accepts: renderer.accepts,
      set: handle.set as (value: unknown) => void,
      commit(value, final = true) {
        renderer.update(value as V);
        lastFinal = undefined; // so it fires even when the value is the same
        commit(value as V, final);
      },
      drive(value, edit) {
        if (disposed) return;
        if (value === undefined) {
          if (!driven) return;
          driven = null;
          row.classList.remove('rg-driven');
          handle.disable(disabled);
          const v = read();
          shown = snap(v);
          lastFinal = shown;
          renderer.update(v);
          return;
        }
        const was = driven;
        driven = { value: value as V, edit };
        row.classList.add('rg-driven');
        if (!was || !was.edit !== !edit) handle.disable(disabled);
        const s = snap(value as V);
        if (!Object.is(s, shown) && !renderer.isEditing()) {
          shown = s;
          renderer.update(value as V);
        }
      },
    };
    entries.set(handle, entry);
    parentInternals.arrived(entry, name);
  }
  return handle;
}
