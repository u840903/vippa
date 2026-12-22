import { createControl, report } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Container, Control, Entry, KeysOf } from '../core/types.js';
import { internals } from '../core/types.js';
import { SELECT_CSS } from './select.js';
import { accepts, copy, load, walk } from './state.js';

/** Values by path relative to the preset's parent, such as `Colors/sky`. */
export type PresetValues = Record<string, unknown>;
/** Worked out from the current values (by path) each time it's set or compared; may be async. */
export type PresetFn = (now: PresetValues) => PresetValues | Promise<PresetValues>;
/** An option: its values, a function giving them, or either with the paths to compare. */
export type PresetOption =
  | PresetValues
  | PresetFn
  | { values: PresetValues | PresetFn; match: string[] };

const CUSTOM = 'Custom';

/**
 * A drop-down of named sets of values, such as palettes, places or dates. Picking one sets each
 * value as a user edit: the controls show it, `onFinishChange` fires, and `persist` saves it, with
 * Copy and Reset handling it like any edit. The menu shows the option whose values all match the
 * current ones, however they got there, and Custom when none does; picking Custom changes
 * nothing. `obj[key]` gets the name shown. Paths are relative to `parent`, as `values(parent)`
 * gives them. A function option is worked out from the current values, when picked and when
 * compared; an async one (a location) is compared with its last result. `match` limits the
 * comparison to some paths, for values that keep moving such as a clock.
 */
export function preset<T extends object, K extends KeysOf<T, string>>(
  parent: Container,
  obj: T,
  key: K,
  options: { options: Record<string, PresetOption>; label?: string },
): Control<string> {
  const section = internals(parent);
  const names = Object.keys(options.options);
  // Each option as where its values come from, and the paths compared (all, by default).
  const opts = new Map(
    names.map((name) => {
      const o = options.options[name] as PresetOption;
      const wrapped = typeof o === 'object' && 'values' in o && Array.isArray(o.match);
      return [
        name,
        wrapped
          ? { from: o.values as PresetValues | PresetFn, match: o.match as string[] }
          : { from: o as PresetValues | PresetFn, match: undefined },
      ];
    }),
  );
  /** The last result of each async option, by name. */
  const last = new Map<string, PresetValues>();
  const target = obj as Record<K, string>;
  /** An option's values now: a promise for an async one. */
  const run = (
    name: string,
    controls: Map<string, Entry>,
  ): PresetValues | Promise<PresetValues> => {
    const { from } = opts.get(name) as { from: PresetValues | PresetFn };
    if (typeof from !== 'function') return from;
    const now: PresetValues = {};
    for (const [path, e] of controls) now[path] = copy(e.read());
    return from(now);
  };
  const matches = (name: string, controls: Map<string, Entry>): boolean => {
    let values: PresetValues | Promise<PresetValues> | undefined;
    try {
      values = run(name, controls);
    } catch {
      return false;
    }
    if (values instanceof Promise) {
      values.catch(() => {}); // an async option is compared with its last pick's result
      values = last.get(name);
    }
    if (!values) return false;
    const v = values;
    return (opts.get(name)?.match ?? Object.keys(v)).every((path) => {
      const e = controls.get(path);
      return !!e && Object.hasOwn(v, path) && Object.is(e.snap(e.read()), e.snap(v[path]));
    });
  };
  let shown = '';
  /** The option the values match: the one shown while it still does, else the first, else Custom. */
  const find = (): string => {
    const controls = walk(section);
    if (opts.has(shown) && matches(shown, controls)) return shown;
    return names.find((n) => matches(n, controls)) ?? CUSTOM;
  };
  let picks = 0;
  const pick = async (name: string): Promise<void> => {
    if (!opts.has(name)) return; // Custom
    const pickNo = ++picks;
    try {
      const result = run(name, walk(section));
      const values = await result;
      if (pickNo !== picks) return; // another pick came while this one was worked out
      if (result instanceof Promise) last.set(name, values);
      const controls = walk(section);
      for (const [path, value] of Object.entries(values)) {
        const entry = controls.get(path);
        if (!entry) throw new Error(`vippa: preset ${name} sets ${path}, which no control has`);
        if (!accepts(entry, value)) {
          throw new Error(`vippa: preset ${name} gives ${path} a value its control rejects`);
        }
        load(entry, value, true);
      }
    } catch (error) {
      report(error);
    }
  };
  // The control reads the name from the values; `set(name)` picks it.
  const source = Object.defineProperty({}, key, {
    get: find,
    set: (name: string) => void pick(name),
  });
  const control = createControl<string>(
    parent,
    source,
    key,
    'preset',
    options.label ?? String(key),
    (widget, ctx) => {
      adopt(ctx.root, 'select', SELECT_CSS);
      const el = widget.appendChild(document.createElement('select'));
      el.id = ctx.id;
      for (const name of [...names, CUSTOM]) el.append(new Option(name));
      // A pick goes straight to the option: its values fire as edits, and the menu then follows
      // them, so the preset's own name is never committed.
      el.addEventListener('change', () => void pick(el.value), { signal: ctx.signal });
      return {
        update(name) {
          shown = name;
          el.value = name;
          if (target[key] !== name) target[key] = name;
        },
        disable(flag) {
          el.disabled = flag;
        },
        isEditing: () => false,
      };
    },
  );
  return control.listen();
}
