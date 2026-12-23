import { mount } from '../core/control.js';
import { internals } from '../core/registry.js';
import { adopt } from '../core/styles.js';
import type { Container } from '../core/types.js';

const CSS = `/*rg:note*/.rg-note{padding:4px 12px 8px;color:var(--mu);line-height:1.4;overflow-wrap:anywhere;white-space:pre-line}`;

export interface Note {
  readonly element: HTMLElement;
  /** Replaces the text. */
  set(text: string): void;
  dispose(): void;
}

/**
 * A line of text in the panel or a folder, such as a hint about keys. Line breaks in `text`
 * are kept. It holds no value, so `persist` and `changes` ignore it, and `search` hides it
 * while a search is typed.
 */
export function note(parent: Container, text: string): Note {
  adopt(internals(parent).root, 'note', CSS);
  const el = document.createElement('div');
  el.className = 'rg-note';
  el.textContent = text;
  return {
    element: el,
    set(value) {
      el.textContent = value;
    },
    dispose: mount(parent, el, true),
  };
}
