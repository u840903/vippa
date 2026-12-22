import { createControl } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Container, Control } from '../core/types.js';

const CSS = `/*rg:readout*/output{flex:1;min-width:0;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}`;

const decimals = new Intl.NumberFormat('en', { maximumFractionDigits: 3 });
/** 3.14159 → `3.142`, 12000 → `12,000`; anything else as `String()` gives it. */
const show = (value: unknown): string =>
  typeof value === 'number' ? decimals.format(value) : String(value);

/**
 * Shows `obj[key]` in a row, read-only: a label and its value, for data the piece works out,
 * such as a date or a position. Call `listen()` to follow it every frame. It holds no value of
 * its own, so `persist`, Copy and Reset leave it out. `format` turns the value into the text
 * shown; by default numbers keep up to three decimals.
 */
export function readout<T extends object, K extends keyof T>(
  parent: Container,
  obj: T,
  key: K,
  options: { label?: string; format?: (value: T[K]) => string } = {},
): Control<T[K]> {
  const format = options.format ?? show;
  return createControl<T[K]>(
    parent,
    obj,
    key,
    'readout',
    options.label ?? String(key),
    (widget, ctx) => {
      adopt(ctx.root, 'readout', CSS);
      const out = widget.appendChild(document.createElement('output'));
      out.id = ctx.id;
      const text = out.appendChild(new Text());
      return {
        // Compared as text, so a change below what's shown costs nothing.
        snapshot: format,
        update(value) {
          const s = format(value);
          if (text.data !== s) text.data = out.title = s;
        },
        disable() {},
        isEditing: () => false,
      };
    },
    { stateless: true },
  );
}
