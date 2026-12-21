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

// Sheet heights, as shares of the window: half, and full less a strip at the top.
const HALF = '50dvh';
const FULL = 'calc(100dvh - 48px)';

/**
 * On a narrow screen, lets the floating panel's title bar be dragged: up to open it and make the
 * sheet taller, down to make it shorter or close it. On release it snaps to closed, half or
 * full height. A tap still opens and closes it.
 */
function sheet(host: HTMLElement, details: HTMLDetailsElement, signal: AbortSignal): void {
  const summary = details.firstElementChild as HTMLElement;
  const narrow = matchMedia('(max-width:600px)');
  let pointer = -1;
  let startY = 0;
  let startH = 0;
  let moved = false;
  const on = <E extends Event>(type: string, fn: (e: E) => void): void =>
    summary.addEventListener(type, fn as EventListener, { signal });
  on<PointerEvent>('pointerdown', (e) => {
    if (!narrow.matches || e.button) return;
    pointer = e.pointerId;
    startY = e.clientY;
    startH = details.open ? host.offsetHeight : 0;
    moved = false;
  });
  on<PointerEvent>('pointermove', (e) => {
    if (e.pointerId !== pointer) return;
    const dy = startY - e.clientY;
    if (!moved && Math.abs(dy) < 6) return;
    if (!moved) {
      try {
        summary.setPointerCapture(pointer);
      } catch {
        // Synthetic or already released pointers cannot be captured.
      }
    }
    moved = true;
    details.open = true;
    host.style.setProperty('--rg-sheet', `${Math.max(startH + dy, summary.offsetHeight)}px`);
  });
  const end = (e: PointerEvent): void => {
    if (e.pointerId !== pointer) return;
    pointer = -1;
    if (!moved) return;
    const share = host.offsetHeight / innerHeight;
    details.open = share > 0.25;
    host.style.setProperty('--rg-sheet', share > 0.75 ? FULL : HALF);
  };
  on('pointerup', end);
  on('pointercancel', end);
  // A drag ends in a click on the title bar, which would open or close the panel again.
  on<MouseEvent>('click', (e) => {
    if (moved) e.preventDefault();
    moved = false;
  });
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
    sheet(host, details, signal);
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
