import { createControl, fire, report } from '../core/control.js';
import { internals } from '../core/registry.js';
import type { Container, Control, Entry, KeysOf } from '../core/types.js';
import { selectWidget } from './select.js';
import { accepts, load, same, values, walk } from './state.js';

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
 * comparison to some paths, for values that keep moving such as a clock. `onChange` and
 * `onFinishChange` get the name once the user has picked an option and its values are set.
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
  /** The last result of each async option, by name: compared, never re-run, until picked again. */
  const last = new Map<string, PresetValues | undefined>();
  const target = obj as Record<K, string>;
  /** An option's values for `now`: a promise for an async one. */
  const run = (name: string, now: PresetValues): PresetValues | Promise<PresetValues> => {
    const { from } = opts.get(name) as { from: PresetValues | PresetFn };
    return typeof from === 'function' ? from(now) : from;
  };
  const matches = (name: string, controls: Map<string, Entry>, now: PresetValues): boolean => {
    let v: PresetValues | Promise<PresetValues> | undefined;
    if (last.has(name)) v = last.get(name);
    else {
      try {
        v = run(name, now);
      } catch {
        return false;
      }
      if (v instanceof Promise) {
        v.catch(() => {});
        last.set(name, undefined); // async: compared with its picks' results from now on
        return false;
      }
    }
    if (!v) return false;
    const values = v;
    return (opts.get(name)?.match ?? Object.keys(values)).every((path) => {
      const e = controls.get(path);
      return !!e && Object.hasOwn(values, path) && same(e, values[path]);
    });
  };
  let shown = '';
  /** The option the values match: the one shown while it still does, else the first, else Custom. */
  const find = (): string => {
    const controls = walk(section);
    const now = values(parent);
    if (opts.has(shown) && matches(shown, controls, now)) return shown;
    return names.find((n) => matches(n, controls, now)) ?? CUSTOM;
  };
  const changeCbs = new Set<(name: string) => void>();
  const finishCbs = new Set<(name: string) => void>();
  let picks = 0;
  /** Sets an option's values; `user` when it was picked in the menu, not from code. */
  const pick = async (name: string, user = false): Promise<void> => {
    if (!opts.has(name)) return; // Custom
    const pickNo = ++picks;
    try {
      const result = run(name, values(parent));
      const picked = await result;
      if (pickNo !== picks) return; // another pick came while this one was worked out
      if (result instanceof Promise) last.set(name, picked);
      const controls = walk(section);
      for (const [path, value] of Object.entries(picked)) {
        const entry = controls.get(path);
        if (!entry) throw new Error(`vippa: preset ${name} sets ${path}, which no control has`);
        if (!accepts(entry, value)) {
          throw new Error(`vippa: preset ${name} gives ${path} a value its control rejects`);
        }
        load(entry, value, true);
      }
      if (!user) return;
      // So `obj[key]` has the name when the callbacks run.
      shown = name;
      control.refresh();
      fire(changeCbs, name);
      fire(finishCbs, name);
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
      // A pick goes straight to the option: its values fire as edits, and the menu then follows
      // them, so the preset's own name is never committed.
      const el = selectWidget(widget, ctx, [...names, CUSTOM], (i) => {
        void pick(names[i] ?? CUSTOM, true);
      });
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
    { stateless: true },
  );
  Object.assign(control, {
    onChange(cb: (name: string) => void) {
      changeCbs.add(cb);
      return () => changeCbs.delete(cb);
    },
    onFinishChange(cb: (name: string) => void) {
      finishCbs.add(cb);
      return () => finishCbs.delete(cb);
    },
  });
  return control.listen();
}
