import { createControl } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Container } from '../core/types.js';

// Readouts flow two to a line as tiles: the label small above the value, hairlines between. They
// sit at the bottom of their section and run to its edge; the row above them gets the section's top
// spacing below it.
const R = '[data-control=readout]';
const CSS = `/*rg:readout*/.rg-children:has(>${R}){flex-flow:row wrap}
.rg-children:has(>${R})>*{flex:1 0 100%;box-sizing:border-box}
.rg-children>${R}{flex:0 0 50%;flex-direction:column;gap:3px;padding-top:11px;padding-bottom:9px;box-shadow:inset 0 1px var(--l)}
.rg-children>${R}:nth-child(even of ${R}){box-shadow:inset 0 1px var(--l),inset 1px 0 var(--l)}
.rg-children>${R}{order:1}
.rg-children:has(>${R}){padding-bottom:0}
.rg-children:has(>${R})>.rg-row:not(${R}):not(:has(~.rg-row:not(${R}))){padding-bottom:9px}
${R}>.rg-widget{min-height:0}
${R}>label{flex:none;line-height:1.2;font-size:9px;letter-spacing:.08em;text-transform:uppercase}
${R} output{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--fg)}`;

const decimals = new Intl.NumberFormat('en', { maximumFractionDigits: 3 });
/** 3.14159 → `3.142`, 12000 → `12,000`; anything else as `String()` gives it. */
const show = (value: unknown): string =>
  typeof value === 'number' ? decimals.format(value) : String(value);

/** A readout's handle: it is never edited, so it has nothing to set or listen for changes with. */
export interface Readout<V> {
  readonly element: HTMLElement;
  get(): V;
  /** Follows `obj[key]` every animation frame. */
  listen(flag?: boolean): Readout<V>;
  /** Shows the value now. */
  refresh(): void;
  dispose(): void;
}

/**
 * Shows `obj[key]` as a tile, read-only: a small label above its value, two tiles to a line at
 * the bottom of the section, for data the piece works out,
 * such as a date or a position. Call `listen()` to follow it every frame. It holds no value of
 * its own, so `persist`, Copy and Reset leave it out. `format` turns the value into the text
 * shown; by default numbers keep up to three decimals.
 */
export function readout<T extends object, K extends keyof T>(
  parent: Container,
  obj: T,
  key: K,
  options: { label?: string; format?: (value: T[K]) => string } = {},
): Readout<T[K]> {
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
