import { createContainer } from '../core/container.js';
import { internals } from '../core/registry.js';
import { adopt } from '../core/styles.js';
import type { Container, Folder } from '../core/types.js';

const CSS = `/*rg:folder*/.rg-folder>summary{font-weight:600}
.rg-row+.rg-folder{margin-top:6px}
.rg-folder .rg-folder>summary{color:var(--mu);font-weight:500}
.rg-folder>.rg-children{margin:0 0 6px 6px;padding:7px 0;border-radius:8px 0 0 8px;background:var(--in)}`;

/**
 * Creates a collapsible group inside `parent`. `icon` is an element shown before the title,
 * such as `icon(Waves)` from `vippa/icon`. With `header: false` the group has no title bar and
 * is always open: its controls sit in the same inset as an open group's. `key` is its part of its
 * controls' paths, by default `title`: with one, the title can change and saved values, scenes and
 * journeys still find the controls.
 */
export function folder(
  parent: Container,
  title: string,
  options: { open?: boolean; icon?: Element; header?: boolean; key?: string } = {},
): Folder {
  const section = internals(parent);
  const { root } = section;
  adopt(root, 'folder', CSS);
  return createContainer(root, 'rg-folder', title, options, (element) => ({ element }), section)
    .handle;
}
