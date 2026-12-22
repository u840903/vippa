import { folder } from '../controls/folder.js';
import { adopt } from '../core/styles.js';
import type { Folder, Panel } from '../core/types.js';
import { internals } from '../core/types.js';
import { row, rowStyles } from './scenes.js';
import type { Journey } from './types.js';

// A bar on top (elapsed, the scrub bar, the length, play/pause), then a row per journey, drawn
// as the Scenes section draws its scenes. Nothing moves when a journey is picked.
const CSS = `/*rg:journeys*/.rg-tl{display:flex;align-items:center;gap:8px;padding:2px 10px 4px}
.rg-tl>button{flex:none;display:grid;place-items:center;width:22px;height:22px;margin-right:-5px;padding:0;border:0;border-radius:6px;background:none;color:var(--fg);cursor:pointer;transition:background .15s}
@media (hover:hover){.rg-tl>button:hover{background:var(--f)}}
.rg-tl>button:focus-visible{outline:1px solid var(--a);outline-offset:-1px}
.rg-tl>button svg{width:12px;height:12px;fill:currentColor}
.rg-tl input{flex:1;min-width:0;height:12px;margin:0;appearance:none;background:none;cursor:pointer}
.rg-tl input::-webkit-slider-runnable-track{height:2px;border-radius:1px;background:linear-gradient(90deg,var(--a) var(--p,0%),var(--f) var(--p,0%))}
.rg-tl input::-moz-range-track{height:2px;border-radius:1px;background:linear-gradient(90deg,var(--a) var(--p,0%),var(--f) var(--p,0%))}
.rg-tl input::-webkit-slider-thumb{appearance:none;width:8px;height:8px;margin-top:-3px;border-radius:50%;background:var(--a)}
.rg-tl input::-moz-range-thumb{width:8px;height:8px;border:0;border-radius:50%;background:var(--a)}
.rg-tl span{flex:none;font-size:10px;color:var(--mu);font-variant-numeric:tabular-nums}`;

const PLAY = 'M8 5.5v13l11-6.5z';
const PAUSE = 'M7 5h3.5v14H7zm6.5 0H17v14h-3.5z';
const two = (n: number): string => String(Math.floor(n)).padStart(2, '0');
/** 75 s → `01:15`; from an hour on, 5400 s → `1:30:00`. */
export const mmss = (s: number): string =>
  s >= 3600
    ? `${Math.floor(s / 3600)}:${two((s / 60) % 60)}:${two(s % 60)}`
    : `${two(s / 60)}:${two(s % 60)}`;
/** Sets a text node's text only when it changes: every write is a DOM mutation. */
const write = (node: Text, s: string): void => {
  if (node.data !== s) node.data = s;
};

export interface JourneyView {
  readonly box: Folder;
  /** Shows the journey (null: none yet), whether it plays, and its time. Writes only what changed. */
  show(current: string | null, playing: boolean, t: number): void;
}

export function journeySection(
  panel: Panel,
  list: Record<string, Journey>,
  look: { icon?: Element; open?: boolean },
  on: { pick(name: string): void; toggle(): void; seek(t: number): void },
): JourneyView {
  const box = folder(panel, 'Journeys', look);
  const inner = internals(box);
  adopt(inner.root, 'journeys', CSS);
  rowStyles(panel);
  const listen = (el: EventTarget, type: string, fn: () => void): void =>
    el.addEventListener(type, fn, { signal: inner.signal });
  const bar = document.createElement('div');
  bar.className = 'rg-tl';
  const elapsed = bar.appendChild(document.createElement('span')).appendChild(new Text());
  const range = bar.appendChild(document.createElement('input'));
  range.type = 'range';
  range.min = '0';
  range.step = 'any';
  range.setAttribute('aria-label', 'Time');
  const total = bar.appendChild(document.createElement('span')).appendChild(new Text());
  const button = bar.appendChild(document.createElement('button'));
  button.type = 'button';
  const svg = button.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const icon2 = svg.appendChild(document.createElementNS(svg.namespaceURI, 'path'));
  inner.body.append(bar);
  listen(button, 'click', () => on.toggle());
  listen(range, 'input', () => on.seek(Number(range.value)));
  const rows = new Map<string, HTMLButtonElement>();
  for (const [name, j] of Object.entries(list)) {
    const el = row(inner.body, name, j.description);
    rows.set(name, el);
    listen(el, 'click', () => on.pick(name));
  }

  let shown: [string | null, boolean, number] = ['', false, -1];
  return {
    box,
    show(current, playing, t) {
      const name = current ?? Object.keys(list)[0] ?? null;
      const seconds = name ? (list[name]?.seconds ?? 0) : 0;
      if (shown[0] !== current || shown[1] !== playing) {
        for (const [n, el] of rows) el.setAttribute('aria-current', String(n === current));
        button.setAttribute('aria-pressed', String(playing));
        button.setAttribute('aria-label', playing ? 'Pause' : 'Play');
        icon2.setAttribute('d', playing ? PAUSE : PLAY);
        range.max = String(seconds);
        write(total, mmss(seconds));
      }
      // the scrub bar moves in thousandths of the journey
      const p = seconds ? Math.round((t / seconds) * 1000) : 0;
      if (p !== shown[2] || shown[0] !== current) {
        range.value = String(t);
        range.style.setProperty('--p', `${p / 10}%`);
      }
      write(elapsed, mmss(t));
      shown = [current, playing, p];
    },
  };
}
