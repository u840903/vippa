import { glyph } from '../core/glyph.js';
import { internals } from '../core/registry.js';
import { adopt } from '../core/styles.js';
import type { Folder } from '../core/types.js';

const CSS = `/*rg:scenes*/.rg-scene{display:flex;align-items:center;gap:8px;width:calc(100% - 8px);margin:0 4px;padding:6px 10px 6px 6px;border:0;border-radius:6px;background:0 0;color:var(--fg);text-align:left;cursor:pointer;transition:background .15s}
@media (hover:hover){.rg-scene:hover{background:var(--f)}}
.rg-scene:focus-visible{outline:1px solid var(--a);outline-offset:-1px}
.rg-scene>span{flex:1;display:flex;flex-direction:column;gap:1px;min-width:0}
.rg-scene b{font-weight:500}
.rg-scene small{font-size:10.5px;line-height:1.35;color:var(--mu)}
.rg-scene svg{flex:none;width:12px;height:12px;fill:none;stroke:var(--mu);stroke-width:2.3;stroke-linecap:round;stroke-linejoin:round;visibility:hidden}
.rg-scene[aria-checked=true] b,.rg-scene[aria-current=true] b{color:var(--a)}
.rg-scene[aria-checked=true] svg,.rg-scene[aria-current=true] svg{visibility:visible;stroke:var(--a)}`;

// Lucide's check icon (ISC license).
const CHECK = 'M20 6 9 17l-5-5';

/** Adds a row to `box`, a scene or a journey: a button with a name, a description, and a check mark. */
export function row(box: Folder, name: string, description?: string): HTMLButtonElement {
  const { root, body } = internals(box);
  adopt(root, 'scenes', CSS);
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'rg-scene';
  const text = el.appendChild(document.createElement('span'));
  text.appendChild(document.createElement('b')).textContent = name;
  if (description) text.appendChild(document.createElement('small')).textContent = description;
  glyph(el, CHECK);
  body.append(el);
  return el;
}
