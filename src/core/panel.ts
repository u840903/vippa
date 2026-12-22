import { report } from './control.js';
import { installKeyIsolation } from './isolation.js';
import { adopt, BASE_CSS } from './styles.js';
import type { Child, FinishListener, Panel, PanelOptions } from './types.js';
import { hiddenRoots, setInternals } from './types.js';

/**
 * Builds the `<details>` body shared by panels and folders, open by default. Without `header`
 * (false) it is always open and its summary is hidden: a `<details>` with none would show the
 * browser's own.
 */
export function createSection(
  className: string,
  title: string,
  { open = true, icon, header }: { open?: boolean; icon?: Element; header?: boolean },
): { details: HTMLDetailsElement; body: HTMLDivElement } {
  const details = document.createElement('details');
  details.className = className;
  const summary = document.createElement('summary');
  summary.hidden = header === false;
  details.open = open || summary.hidden;
  const name = document.createElement('span');
  name.textContent = title;
  if (icon) summary.append(icon);
  summary.append(name);
  const body = document.createElement('div');
  body.className = 'rg-children';
  details.append(summary, body);
  return { details, body };
}

/** Runs container-level `onFinishChange` listeners; a throwing listener is reported. */
export function emit(listeners: Set<FinishListener>, value: unknown, path: string): void {
  for (const cb of [...listeners]) {
    try {
      cb(value, path);
    } catch (error) {
      report(error);
    }
  }
}

/**
 * On a narrow screen an open sheet lies over a veil that fills the window above it. A press on
 * the veil closes the sheet, and none of the press reaches the page, so the piece underneath
 * never sees the tap that closed the panel.
 */
function sheet(root: ShadowRoot, details: HTMLDetailsElement, signal: AbortSignal): void {
  const veil = document.createElement('div');
  veil.className = 'rg-veil';
  for (const type of [
    'pointerdown',
    'pointerup',
    'mousedown',
    'mouseup',
    'click',
    'touchstart',
    'touchend',
  ])
    veil.addEventListener(type, (e) => e.stopPropagation(), { signal });
  veil.addEventListener(
    'pointerdown',
    () => {
      details.open = false;
    },
    { signal },
  );
  root.prepend(veil);
}

/** Creates a panel in its own shadow root. */
export function panel(options: PanelOptions = {}): Panel {
  const host = document.createElement('div');
  host.setAttribute('data-vippa', '');
  const root = host.attachShadow({ mode: 'open' });
  adopt(root, 'base', BASE_CSS);
  const controller = new AbortController();
  const { signal } = controller;
  const children = new Set<Child>();
  const { details, body } = createSection('rg-panel', options.title ?? 'Controls', options);
  root.append(details);
  if (options.hidden) {
    host.hidden = true;
    hiddenRoots.add(root);
  }

  // Without a container the panel floats top-right, or on a narrow screen docks to the bottom
  // as a sheet (styles in BASE_CSS, on :host(.rg-host)).
  if (!options.container) {
    host.className = 'rg-host';
    details.classList.add('rg-fixed');
    sheet(root, details, signal);
  }
  if (options.width !== undefined) host.style.setProperty('--vippa-width', `${options.width}px`);
  const lw = options.labelWidth;
  if (lw !== undefined) {
    host.style.setProperty('--vippa-label-width', typeof lw === 'number' ? `${lw}px` : lw);
  }
  installKeyIsolation(root, signal);

  let disposed = false;
  const handle: Panel = {
    host,
    root,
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
      host.remove();
    },
  };
  const finish = new Set<FinishListener>();
  setInternals(handle, {
    root,
    signal,
    body,
    children,
    name: '',
    finish,
    finished: (value, path) => emit(finish, value, path),
  });
  (options.container ?? document.body).append(host);
  return handle;
}
