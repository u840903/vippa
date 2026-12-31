import { createContainer } from './container.js';
import { installKeyIsolation } from './isolation.js';
import { hiddenRoots } from './registry.js';
import { adopt, BASE_CSS } from './styles.js';
import type { Panel, PanelOptions } from './types.js';

/**
 * On a narrow screen an open drawer lies over a veil that fills the window beside it. A press on
 * the veil closes the drawer, and none of the press reaches the page, so the piece underneath
 * never sees the tap that closed the panel.
 */
function drawer(root: ShadowRoot, details: HTMLDetailsElement, signal: AbortSignal): void {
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
  const { handle, details, signal } = createContainer(
    root,
    'rg-panel',
    options.title ?? 'Controls',
    { open: options.open, icon: options.icon },
    () => ({ host, root }),
    undefined,
    host,
  );
  if (options.hidden) {
    host.hidden = true;
    hiddenRoots.add(root);
  }

  // Without a container the panel floats top-right, or on a narrow screen fills its right edge
  // as a drawer (styles in BASE_CSS, on :host(.rg-host)).
  if (!options.container) {
    host.className = 'rg-host';
    details.classList.add('rg-fixed');
    drawer(root, details, signal);
  }
  if (options.width !== undefined) host.style.setProperty('--vippa-width', `${options.width}px`);
  const lw = options.labelWidth;
  if (lw !== undefined) {
    host.style.setProperty('--vippa-label-width', typeof lw === 'number' ? `${lw}px` : lw);
  }
  installKeyIsolation(root, signal);
  (options.container ?? document.body).append(host);
  return handle;
}
