import type { RenderContext } from '../core/control.js';
import { createControl } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Container, Control } from '../core/types.js';

// The up-and-down arrow is four 4px tiles, each holding one diagonal stroke.
const D = (deg: number): string =>
  `linear-gradient(${deg}deg,#0000 calc(50% - .7px),var(--mu) 0 calc(50% + .7px),#0000 0)`;
const CSS = `/*rg:select*/select{appearance:none;cursor:pointer;padding-right:22px;background-image:${D(-45)},${D(45)},${D(45)},${D(-45)};background-size:4px 4px;background-repeat:no-repeat;background-position:right 12px top 5px,right 8px top 5px,right 12px bottom 5px,right 8px bottom 5px}`;

/** A `<select>` in a control's widget, with one option per label; `pick` gets the index chosen. */
export function selectWidget(
  widget: HTMLElement,
  ctx: Pick<RenderContext<unknown>, 'id' | 'root' | 'signal'>,
  labels: readonly string[],
  pick: (index: number) => void,
): HTMLSelectElement {
  adopt(ctx.root, 'select', CSS);
  const el = widget.appendChild(document.createElement('select'));
  el.id = ctx.id;
  for (const label of labels) el.append(new Option(label));
  el.addEventListener('change', () => pick(el.selectedIndex), { signal: ctx.signal });
  return el;
}

/** A drop-down whose options come from an array (label `String(v)`) or a label-to-value record. */
export function select<T extends object, K extends keyof T>(
  parent: Container,
  obj: T,
  key: K,
  options: { options: readonly T[K][] | Record<string, T[K]>; label?: string },
): Control<T[K]> {
  const source = options.options;
  const entries: [string, T[K]][] = Array.isArray(source)
    ? (source as readonly T[K][]).map((v): [string, T[K]] => [String(v), v])
    : Object.entries(source as Record<string, T[K]>);
  return createControl<T[K]>(
    parent,
    obj,
    key,
    'select',
    options.label ?? String(key),
    (widget, ctx) => {
      const el = selectWidget(
        widget,
        ctx,
        entries.map(([label]) => label),
        (i) => {
          const entry = entries[i];
          if (entry) ctx.commit(entry[1], true);
        },
      );
      return {
        update(value) {
          el.selectedIndex = entries.findIndex(([, v]) => Object.is(v, value));
        },
        disable(flag) {
          el.disabled = flag;
        },
        isEditing: () => false,
        accepts: (value) => entries.some(([, v]) => Object.is(v, value)),
      };
    },
  );
}
