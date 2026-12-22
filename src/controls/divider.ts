import { mount } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Container } from '../core/types.js';
import { internals } from '../core/types.js';

// A row, so a folder's inset runs on through it, holding a hairline.
const CSS = `/*rg:divider*/.rg-divider{padding-block:6px}
.rg-divider::before{content:"";flex:1;height:1px;background:var(--l)}`;

/**
 * A thin line between groups of rows in the panel or a folder. It holds no value, so `persist`,
 * Copy and Reset ignore it, and `search` hides it while a search is typed.
 */
export function divider(parent: Container): { readonly element: HTMLElement; dispose(): void } {
  adopt(internals(parent).root, 'divider', CSS);
  const el = document.createElement('div');
  el.className = 'rg-row rg-divider';
  el.setAttribute('role', 'separator');
  return { element: el, dispose: mount(parent, el, true) };
}
