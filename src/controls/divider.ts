import { adopt } from '../core/styles.js';
import type { Child, Container } from '../core/types.js';
import { internals } from '../core/types.js';

// A row, so a folder's inset runs on through it, holding a hairline.
const CSS = `/*rg:divider*/.rg-divider{padding-top:6px;padding-bottom:6px}
.rg-divider::before{content:"";flex:1;height:1px;background:var(--l)}`;

/**
 * A thin line between groups of rows in the panel or a folder. It holds no value, so `persist`,
 * Copy and Reset ignore it, and `search` hides it while a search is typed.
 */
export function divider(parent: Container): { readonly element: HTMLElement; dispose(): void } {
  const section = internals(parent);
  adopt(section.root, 'divider', CSS);
  const el = document.createElement('div');
  el.className = 'rg-row rg-divider';
  el.setAttribute('role', 'separator');
  section.body.append(el);
  let disposed = false;
  const child: Child = { refresh() {}, dispose: () => handle.dispose() };
  const handle = {
    element: el,
    dispose() {
      if (disposed) return;
      disposed = true;
      el.remove();
      section.children.delete(child);
    },
  };
  section.children.add(child);
  return handle;
}
