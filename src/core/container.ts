import { fire } from './control.js';
import { setInternals } from './registry.js';
import type {
  ArrivalListener,
  Child,
  Container,
  ContainerInternals,
  FinishListener,
} from './types.js';

interface SectionOptions {
  open?: boolean;
  icon?: Element;
  header?: boolean;
  key?: string;
}

/** What the handles of panels and folders have in common. */
interface Section {
  open(flag?: boolean): void;
  refresh(): void;
  dispose(): void;
}

/**
 * Builds the `<details>` that panels and folders are, open by default, and its handle: `own`'s
 * members and the shared ones. Without `header` (false) it is always open and its summary is
 * hidden: a `<details>` with none would show the browser's own. `parent` is the container a
 * folder goes in; a panel has none. Disposing removes `outer`, by default the `<details>`.
 */
export function createContainer<T extends object>(
  root: ShadowRoot,
  className: string,
  title: string,
  { open = true, icon, header, key = title }: SectionOptions,
  own: (details: HTMLDetailsElement) => T,
  parent?: ContainerInternals,
  outer?: Element,
): { handle: T & Section; details: HTMLDetailsElement; signal: AbortSignal } {
  const details = document.createElement('details');
  details.className = className;
  const summary = document.createElement('summary');
  summary.hidden = header === false;
  details.open = open || summary.hidden;
  const heading = document.createElement('span');
  heading.textContent = title;
  if (icon) summary.append(icon);
  summary.append(heading);
  const body = document.createElement('div');
  body.className = 'rg-children';
  details.append(summary, body);

  const controller = new AbortController();
  const { signal } = controller;
  const children = new Set<Child>();
  const finish = new Set<FinishListener>();
  const arrivals = new Set<ArrivalListener>();
  let disposed = false;
  const handle = Object.assign(own(details), {
    open(flag = true) {
      details.open = flag;
    },
    refresh() {
      for (const child of [...children]) child.refresh();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const child of [...children]) child.dispose();
      controller.abort();
      (outer ?? details).remove();
      parent?.children.delete(handle);
    },
  }) as T & Section;
  setInternals(handle as unknown as Container, {
    root,
    signal,
    body,
    children,
    name: parent ? key : '',
    title,
    finish,
    finished(value, path) {
      fire(finish, value, path);
      parent?.finished(value, `${key}/${path}`);
    },
    arrivals,
    arrived(entry, path) {
      fire(arrivals, entry, path);
      parent?.arrived(entry, `${key}/${path}`);
    },
  });
  parent?.children.add(handle);
  (parent?.body ?? root).append(details);
  return { handle, details, signal };
}
