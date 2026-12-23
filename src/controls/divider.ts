import { mount } from '../core/control.js';
import { internals } from '../core/registry.js';
import { adopt } from '../core/styles.js';
import type { Container } from '../core/types.js';

// A row, so a folder's inset runs on through it, holding a hairline. At the top of the panel that
// inset is drawn by the rows themselves, so there it is part of it only between two rows; next to a
// section it is the line alone, and rows on its other side end their inset as they do at a section.
const TOP = '.rg-panel>.rg-children>';
const CSS = `/*rg:divider*/.rg-divider{padding-block:6px}
.rg-divider::before{content:"";flex:1;height:1px;background:var(--l)}
${TOP}.rg-divider:is(:first-child,:last-child,:not(.rg-row)+*,:has(+:not(.rg-row))){padding-block:6px;border-radius:0;background:none}
${TOP}.rg-divider+.rg-folder{margin-top:0}
${TOP}.rg-row:has(+.rg-divider+:not(.rg-row)){padding-bottom:9px;border-bottom-left-radius:8px}
${TOP}:not(.rg-row)+.rg-divider+.rg-row{padding-top:9px;border-top-left-radius:8px}`;

/**
 * A thin line between groups of rows, or between groups of folders. It holds no value, so
 * `persist`, Copy and Reset ignore it, and `search` hides it while a search is typed.
 */
export function divider(parent: Container): { readonly element: HTMLElement; dispose(): void } {
  adopt(internals(parent).root, 'divider', CSS);
  const el = document.createElement('div');
  el.className = 'rg-row rg-divider';
  el.setAttribute('role', 'separator');
  return { element: el, dispose: mount(parent, el, true) };
}
