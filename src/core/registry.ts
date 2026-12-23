// What the library keeps about panels, folders and rows without putting it on their handles.
import type { Child, Container, ContainerInternals, Entry } from './types.js';

/** Shadow roots of panels built with `hidden`: `persist` leaves them alone. */
export const hiddenRoots: WeakSet<ShadowRoot> = new WeakSet();

const registry = new WeakMap<Container, ContainerInternals>();

/** What `search` matches a row by: its label and property name. Folder titles come from the tree. */
export const names: WeakMap<Element, string> = new WeakMap();
/** What else pauses with a panel's toolbar (a playing journey), by the panel's root. */
export const pausers: WeakMap<
  ShadowRoot,
  Set<(paused: boolean) => void>
> = /* @__PURE__ */ new WeakMap();
/** Rows that describe or divide the rows around them, so they step aside while a search is typed. */
export const asides: WeakSet<Element> = /* @__PURE__ */ new WeakSet();

/** Value controls, for the state functions. */
export const entries: WeakMap<Child, Entry> = new WeakMap();

export function sectionOf(child: Child): ContainerInternals | undefined {
  return registry.get(child as Container);
}

export function internals(container: Container): ContainerInternals {
  const value = registry.get(container);
  if (!value) throw new Error('vippa: not a panel or folder, or already disposed');
  return value;
}

export function setInternals(container: Container, value: ContainerInternals): void {
  registry.set(container, value);
}
