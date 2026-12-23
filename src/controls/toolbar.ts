import { isTextEntry } from '../core/isolation.js';
import { adopt } from '../core/styles.js';
import type { Panel } from '../core/types.js';
import { internals, pausers } from '../core/types.js';
import { BUTTON_CSS } from './button.js';
import { folder } from './folder.js';

export interface ToolbarOptions {
  /**
   * Shows a Pause button, and Space toggles it. vippa can't stop your loop, so it calls this
   * with `true` to pause and `false` to play; a playing journey pauses and resumes with it.
   */
  pause?: (paused: boolean) => void;
  /** Shows a Fullscreen button, where the browser offers fullscreen. */
  fullscreen?: boolean;
  /**
   * Shows a Hide button, which hides the whole panel. Hovering where its title was shows it
   * again for as long as the pointer stays; a click or tap there brings it back. Remembered for
   * the page.
   */
  hide?: boolean;
}

export interface Toolbar {
  readonly element: HTMLElement;
  /** Whether the piece is paused. */
  readonly paused: boolean;
  /** Pauses, or plays with `false`, as the Pause button does. */
  pause(flag?: boolean): void;
  dispose(): void;
}

// A section with no heading, kept first in the panel; its buttons share one row.
const CSS = `/*rg:toolbar*/.rg-toolbar{order:-1}
.rg-tools{gap:6px}
.rg-tools .rg-btn{flex-direction:column;justify-content:center;gap:4px;height:auto;padding:8px 4px 7px;color:var(--fg);font:inherit;font-size:10.5px;font-weight:500;background:none;box-shadow:none}
.rg-tools .rg-btn:hover{background:var(--f)}
.rg-tools svg{width:15px;height:15px;flex:none;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.rg-gone:not(:hover){opacity:0}
.rg-gone:not(:hover)>.rg-children{display:none}
.rg-panel{transition:opacity .2s}`;

// Lucide-style 24px icons.
const PAUSE = 'M8 5v14M16 5v14';
const PLAY = 'M7 4.5v15L19 12z';
const FULL =
  'M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3';
const SMALL =
  'M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3';
const SHOW = 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z';
const HIDE =
  'M2 2l20 20M6.7 6.7C3.9 8.5 2 12 2 12s3.6 7 10 7c1.9 0 3.6-.6 5-1.5M10 5.2c.6-.1 1.3-.2 2-.2 6.4 0 10 7 10 7a18 18 0 0 1-2.2 3.2';

/**
 * Adds a row of Pause, Fullscreen and Hide buttons at the top of `panel`, under its title: each
 * shown only when its option is given.
 */
export function toolbar(panel: Panel, options: ToolbarOptions): Toolbar {
  const box = folder(panel, '', { header: false });
  const { root, signal } = internals(box);
  adopt(root, 'button', BUTTON_CSS);
  adopt(root, 'toolbar', CSS);
  box.element.classList.add('rg-toolbar');
  // First in the panel, for Tab and screen readers too: sections added later (live()'s) are
  // prepended, so it moves back to the top.
  const body = internals(panel).body;
  const first = (): void => {
    if (body.firstElementChild !== box.element) body.prepend(box.element);
  };
  first();
  const observer = new MutationObserver(first);
  observer.observe(body, { childList: true });
  signal.addEventListener('abort', () => observer.disconnect());
  const row = internals(box).body.appendChild(document.createElement('div'));
  row.className = 'rg-row rg-tools';
  const on = (el: EventTarget, type: string, fn: (e: Event) => void): void =>
    el.addEventListener(type, fn, { signal });

  const add = (text: string, d: string, run: () => void) => {
    const el = row.appendChild(document.createElement('button'));
    el.type = 'button';
    el.className = 'rg-btn';
    const svg = el.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = svg.appendChild(document.createElementNS(svg.namespaceURI, 'path'));
    const label = el.appendChild(new Text());
    const set = (t: string, p: string): void => {
      label.data = t;
      path.setAttribute('d', p);
    };
    set(text, d);
    on(el, 'click', run);
    return { el, set };
  };

  let paused = false;
  const setPaused = (flag: boolean): void => {
    if (flag === paused) return;
    paused = flag;
    pauseButton?.set(flag ? 'Play' : 'Pause', flag ? PLAY : PAUSE);
    pauseButton?.el.setAttribute('aria-pressed', String(flag));
    options.pause?.(flag);
    for (const fn of pausers.get(root) ?? []) fn(flag);
  };
  const pauseButton = options.pause ? add('Pause', PAUSE, () => setPaused(!paused)) : null;
  if (options.pause) {
    on(window, 'keydown', (e) => {
      const k = e as KeyboardEvent;
      const target = k.composedPath()[0];
      if (k.key !== ' ' || k.repeat || k.ctrlKey || k.metaKey || k.altKey || k.defaultPrevented)
        return;
      if (
        target instanceof Element &&
        (isTextEntry(target) || target.closest('button,select,[contenteditable]'))
      )
        return;
      k.preventDefault();
      setPaused(!paused);
    });
  }

  if (options.fullscreen && document.fullscreenEnabled) {
    const doc = document.documentElement;
    const b = add('Fullscreen', FULL, () => {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void doc.requestFullscreen();
    });
    on(document, 'fullscreenchange', () =>
      document.fullscreenElement ? b.set('Exit', SMALL) : b.set('Fullscreen', FULL),
    );
  }

  if (options.hide) {
    const details = panel.root.querySelector('details') as HTMLDetailsElement;
    const summary = details.querySelector(':scope>summary') as HTMLElement;
    const key = `vippa-hidden:${location.pathname}:${summary.textContent}`;
    const hide = (flag: boolean): void => {
      details.classList.toggle('rg-gone', flag);
      b.set(flag ? 'Show' : 'Hide', flag ? SHOW : HIDE);
      b.el.setAttribute('aria-pressed', String(flag));
      try {
        if (flag) localStorage.setItem(key, '1');
        else localStorage.removeItem(key);
      } catch {}
    };
    const b = add('Hide', HIDE, () => hide(!details.classList.contains('rg-gone')));
    let stored = false;
    try {
      stored = localStorage.getItem(key) === '1';
    } catch {}
    if (stored) hide(true);
    // While hidden, a click on the title brings the panel back instead of collapsing it.
    on(summary, 'click', (e) => {
      if (!details.classList.contains('rg-gone') || (e.target as Element).closest('button')) return;
      e.preventDefault();
      hide(false);
      details.open = true;
    });
  }

  return {
    element: box.element,
    get paused() {
      return paused;
    },
    pause(flag = true) {
      setPaused(flag);
    },
    dispose() {
      box.dispose();
    },
  };
}
