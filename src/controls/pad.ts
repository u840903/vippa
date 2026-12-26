import { createControl, mount } from '../core/control.js';
import { glyph } from '../core/glyph.js';
import { isFromPanel } from '../core/isolation.js';
import { unwatch, type Watched, watch } from '../core/listen.js';
import { entries, hiddenRoots, internals, names, sectionOf } from '../core/registry.js';
import { adopt } from '../core/styles.js';
import type { Container, ContainerInternals, Control, Entry, Folder } from '../core/types.js';
import { watchRows } from '../core/watch-rows.js';
import { folder } from './folder.js';
import { selectWidget } from './select.js';

// The handle's center stays 8px in from the edges, so all of it shows at an axis's ends.
const INSET = 8;
const IN = `(100% - ${2 * INSET}px)`;
const CELL = `calc(${IN} / 8)`;
const EDGE = `${INSET - 0.5}px`;
const LINE = 'var(--g) 1px,#0000 0';
// The menus and the switch share a line, the square is under them. The grid (every eighth) and the
// axes are faint; the brighter lines through the handle are what reads a place off them. --x and --y
// are the handle's place, 0 to 1 from the top left.
const CSS = `/*rg:pad*/.rg-pads>.rg-children{flex-flow:row wrap}
.rg-axis{flex:1 1 0;gap:6px;padding-right:0}
.rg-axis>label{flex:none}
.rg-follow{padding-left:6px}
.rg-follow button{width:22px;height:22px;padding:0;display:grid;place-items:center;border:1px solid var(--l);border-radius:6px;background:var(--f);color:var(--mu);cursor:pointer}
.rg-follow [aria-pressed=true]{background:var(--fg);color:var(--bg)}
.rg-follow svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linejoin:round}
.rg-padrow{flex:0 0 100%;box-sizing:border-box}
.rg-pad{position:relative;flex:1;aspect-ratio:1;margin-top:4px;border-radius:6px;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;cursor:crosshair;--px:calc(${INSET}px + ${IN}*var(--x));--py:calc(${INSET}px + ${IN}*var(--y));--g:color-mix(in srgb,var(--l) 45%,#0000);background:linear-gradient(var(--l) 0 0) 50%/1px 100% no-repeat,linear-gradient(var(--l) 0 0) 50%/100% 1px no-repeat,linear-gradient(90deg,${LINE}) ${EDGE} 0/${CELL} 100%,linear-gradient(${LINE}) 0 ${EDGE}/100% ${CELL},var(--f)}
.rg-pad>*,.rg-pad::before,.rg-pad::after{position:absolute;pointer-events:none}
.rg-pad::before,.rg-pad::after{content:"";background:var(--mu)}
.rg-pad::before{left:var(--px);top:0;width:1px;height:100%;translate:-50%}
.rg-pad::after{top:var(--py);left:0;height:1px;width:100%;translate:0 -50%}
.rg-pad :is(i,span){font-style:normal;font-size:10px;line-height:12px;font-variant-numeric:tabular-nums;color:var(--mu);transition:opacity .15s}
.rg-pad span{left:8px;top:7px;font-size:11px;color:var(--fg)}
.rg-pad span.rg-away{left:auto;right:8px}
.rg-pad i.rg-away{opacity:0}
.rg-pad i:nth-of-type(1){left:7px;top:calc(50% + 6px)}
.rg-pad i:nth-of-type(2){right:7px;top:calc(50% + 6px)}
.rg-pad i:nth-of-type(3){left:calc(50% + 7px);bottom:6px}
.rg-pad i:nth-of-type(4){left:calc(50% + 7px);top:6px}
.rg-pad b{z-index:1;left:var(--px);top:var(--py);width:14px;height:14px;box-sizing:border-box;border:2px solid var(--fg);border-radius:50%;background:var(--fg);translate:-50% -50%}
.rg-pad.rg-led b{background:var(--bg)}`;

// Lucide's mouse-pointer-2 icon (ISC license).
const POINTER =
  'M13.97 15.76a3 3 0 0 1 1.8-1.8l5.71-2.08a1 1 0 0 0-.1-1.8l-17-7a1 1 0 0 0-1.3 1.3l7 17a1 1 0 0 0 1.86-.04z';

const AXES = ['x', 'y'] as const;
const clamp = (v: number): number => Math.min(1, Math.max(0, v));

/** What a pad holds: the paths its axes move (`''` for none), and whether it follows the mouse. */
export interface PadValues {
  x: string;
  y: string;
  mouse: boolean;
}

interface Target {
  entry: Entry;
  /** The titles of the folders around it. */
  group: string;
  row: HTMLElement;
}

export interface PadOptions {
  /** The section's title. Default `'Pad'`. */
  title?: string;
  open?: boolean;
  icon?: Element;
  /** The section's part of its controls' paths, by default the title. */
  key?: string;
  /** Paths the menus offer, relative to `parent`. Default: every number with a min and max. */
  options?: readonly string[];
}

/**
 * A section, first in `parent` (under the toolbar), with a square that moves two number controls at
 * once: `x` across, `y` upward, each from its min to its max with the middle of its range in the
 * center. Two menus pick which controls they are, by path relative to `parent`, among those with a
 * min and max, whenever they are added.
 * With `mouse` on, the pointer's place in the window sets them, except while it is over a panel.
 * Shift keeps a drag to one axis.
 *
 * What the square sets is a user edit. While the mouse does it, values change (`onChange` fires)
 * but the edit ends (`onFinishChange`, `persist`) only when following is switched off, by its button
 * or a click on the page.
 */
export function pad(parent: Container, obj: PadValues, options: PadOptions = {}): Folder {
  const section = internals(parent);
  const box = folder(parent, options.title ?? 'Pad', options);
  const { root, signal } = internals(box);
  adopt(root, 'pad', CSS);
  box.element.classList.add('rg-pads');
  // First in its parent, under the toolbar, also when sections are put before it later (live()'s).
  const first = (): void => {
    const other = section.body.querySelector(':scope>:not(.rg-toolbar,.rg-pads)');
    if (other && other.compareDocumentPosition(box.element) & Node.DOCUMENT_POSITION_FOLLOWING)
      other.before(box.element);
  };
  first();
  const observer = new MutationObserver(first);
  observer.observe(section.body, { childList: true });

  /** The controls the menus offer, by path. */
  let targets = new Map<string, Target>();
  const collect = (
    sec: ContainerInternals,
    prefix = '',
    group = '',
    out = new Map<string, Target>(),
  ): typeof out => {
    for (const child of sec.children) {
      const sub = sectionOf(child);
      if (sub) {
        const title = group ? `${group} / ${sub.title}` : sub.title;
        collect(sub, `${prefix}${sub.name}/`, title, out);
        continue;
      }
      const entry = entries.get(child);
      const path = prefix + entry?.name;
      if (entry?.range && !out.has(path) && (options.options?.includes(path) ?? true))
        out.set(path, { entry, group, row: (child as Control<unknown>).element });
    }
    return out;
  };

  const menus = AXES.map((axis) => {
    let menu!: HTMLSelectElement;
    const show = (path = obj[axis]): void => {
      menu.value = targets.has(path) ? path : '';
    };
    const control = createControl<string>(box, obj, axis, 'pad', axis, (widget, ctx) => {
      menu = selectWidget(widget, ctx, [], () => {
        ctx.commit(menu.value, true);
        fill();
      });
      return {
        // The value may not be written yet; the square follows on the next frame.
        update: show,
        disable(flag) {
          menu.disabled = flag;
        },
        isEditing: () => false,
        // A path whose control is missing now may have one later.
        accepts: () => true,
      };
    });
    control.element.classList.add('rg-axis');
    return { menu, show };
  });

  const area = document.createElement('div');
  area.className = 'rg-pad';
  area.tabIndex = 0;
  area.setAttribute('role', 'group');
  area.setAttribute('aria-label', 'x and y: arrow keys move them');
  const add = <K extends keyof HTMLElementTagNameMap>(tag: K): HTMLElementTagNameMap[K] =>
    area.appendChild(document.createElement(tag));
  const ends = [0, 1, 2, 3].map(() => add('i'));
  add('b');
  const out = add('span');

  const follow = createControl<boolean>(
    box,
    obj,
    'mouse',
    'pad',
    null,
    (widget, ctx) => {
      const button = widget.appendChild(document.createElement('button'));
      button.type = 'button';
      button.title = button.ariaLabel = 'follow mouse';
      glyph(button, POINTER);
      const update = (on: boolean): void => {
        button.ariaPressed = String(on);
        area.classList.toggle('rg-led', on);
      };
      button.addEventListener(
        'click',
        () => {
          update(!obj.mouse);
          ctx.commit(!obj.mouse, true);
          if (!obj.mouse) finish();
        },
        { signal: ctx.signal },
      );
      return {
        update,
        disable(flag) {
          button.disabled = flag;
        },
        isEditing: () => false,
      };
    },
    { search: 'follow mouse' },
  );
  follow.element.classList.add('rg-follow');

  const row = document.createElement('div');
  row.className = 'rg-row rg-padrow';
  row.append(area);
  names.set(row, 'pad');
  mount(box, row);

  /** The control an axis moves; none when both name the same one and this is `y`. */
  const targetOf = (i: number): Target | undefined =>
    i && obj.y === obj.x ? undefined : targets.get(obj[AXES[i] as 'x']);
  const target = (i: number): Entry | undefined => targetOf(i)?.entry;
  /** Where an axis's value is, 0 to 1; the center without a control. */
  const share = (i: number): number => {
    const t = target(i);
    if (!t?.range) return 0.5;
    const [lo, hi] = t.range;
    return clamp(((t.showing() as number) - lo) / (hi - lo || 1));
  };

  /** What the square shows; it is drawn again when any of it changes. */
  const state = (): unknown[] => AXES.flatMap((axis, i) => [obj[axis], target(i)?.showing()]);
  let shown: unknown[] = [];
  function place(): void {
    shown = state();
    const [x, y] = [share(0), share(1)];
    area.style.setProperty('--x', `${x}`);
    area.style.setProperty('--y', `${1 - y}`);
    const text = (i: number, v: unknown): string => target(i)?.text?.(v as number) ?? '';
    out.textContent = [0, 1]
      .map((i) => text(i, target(i)?.showing()))
      .filter(Boolean)
      .join(', ');
    // A number steps aside for the handle: the values to the other corner, an axis's end out of sight.
    out.classList.toggle('rg-away', x < 0.5 && y > 0.82);
    ends.forEach((el, n) => {
      const i = n >> 1;
      el.textContent = text(i, target(i)?.range?.[(n % 2) as 0 | 1]);
      const [along, across] = i ? [y, x - 0.06] : [x, y + 0.06];
      el.classList.toggle(
        'rg-away',
        Math.abs(along - (n % 2)) < 0.17 && Math.abs(across - 0.5) < 0.12,
      );
    });
  }

  /** Lists the controls in both menus, each without the one the other axis has. */
  let listed = '';
  function fill(): void {
    targets = collect(section);
    const now = JSON.stringify([obj.x, obj.y, ...[...targets].map(([p, t]) => [p, t.entry.label])]);
    if (now !== listed) {
      listed = now;
      menus.forEach(({ menu, show }, i) => {
        menu.replaceChildren(new Option('None', ''));
        let group: HTMLOptGroupElement | undefined;
        for (const [path, t] of targets) {
          const option = new Option(t.entry.label, path);
          option.disabled = path === obj[AXES[1 - i] as 'x'];
          if (group?.label !== t.group) group = undefined;
          if (t.group && !group) {
            group = document.createElement('optgroup');
            group.label = t.group;
            menu.append(group);
          }
          (group ?? menu).append(option);
        }
        show();
      });
    }
    place();
  }

  /** The controls an edit has moved and not ended; an axis may have left one since. */
  const open = new Set<Entry>();
  /** Moves an axis's control, unless it is disabled or a journey has it. */
  const put = (i: number, value: unknown): void => {
    const t = targetOf(i);
    if (!t || t.row.classList.contains('rg-disabled') || Object.is(value, t.entry.showing()))
      return;
    t.entry.commit(value, false);
    open.add(t.entry);
  };
  const putAt = (i: number, at = 0): void => put(i, target(i)?.at?.(clamp(at)));
  /** Moves both controls to a point, given as shares of the axes. */
  const move = (point: readonly number[]): void => {
    point.forEach((at, i) => {
      putAt(i, at);
    });
    place();
  };
  /** Ends the edit where the values are. */
  function finish(): void {
    const moved = [...open];
    open.clear();
    for (const t of moved) t.commit(t.showing());
  }

  let dragging = false;
  let last: number[] = [];
  /** Since Shift went down: from where the pointer has moved, and the values it found. */
  let held: { from: number[]; values: unknown[] } | null = null;
  const drag = (e: PointerEvent): void => {
    const r = area.getBoundingClientRect();
    // The panel is zoomed on a touch screen, and the inset with it.
    const inset = (INSET * r.width) / (area.offsetWidth || r.width);
    const point = [
      (e.clientX - r.left - inset) / (r.width - 2 * inset),
      1 - (e.clientY - r.top - inset) / (r.height - 2 * inset),
    ];
    if (e.shiftKey) {
      held ??= { from: last, values: [target(0)?.showing(), target(1)?.showing()] };
      // The axis it has moved along less goes back to the value it had.
      const [dx = 0, dy = 0] = point.map((v, i) => Math.abs(v - (held?.from[i] ?? 0)));
      const free = dx >= dy ? 0 : 1;
      put(1 - free, held.values[1 - free]);
      putAt(free, point[free]);
      place();
    } else {
      held = null;
      move(point);
    }
    last = point;
  };
  area.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button) return;
      dragging = true;
      held = null;
      last = [share(0), share(1)];
      try {
        area.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointers cannot be captured.
      }
      drag(e);
    },
    { signal },
  );
  area.addEventListener('pointermove', (e) => dragging && drag(e), { signal });
  for (const type of ['pointerup', 'pointercancel'] as const) {
    area.addEventListener(
      type,
      () => {
        if (dragging) finish();
        dragging = false;
      },
      { signal },
    );
  }
  area.addEventListener(
    'keydown',
    (e) => {
      const k = ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'].indexOf(e.key);
      if (k < 0) return;
      e.preventDefault();
      const i = k % 2;
      const t = target(i);
      if (!t?.at) return;
      const by = (k < 2 ? -0.01 : 0.01) * (e.shiftKey ? 10 : 1);
      // On, until a step that lies further that way.
      const from = t.showing() as number;
      let at = share(i);
      do at += by;
      while (at > 0 && at < 1 && (t.at(at) - from) * by <= 0);
      putAt(i, at);
      finish();
      place();
    },
    { signal },
  );

  if (!hiddenRoots.has(root)) {
    window.addEventListener(
      'pointermove',
      (e) => {
        if (obj.mouse && !dragging && !isFromPanel(e))
          move([e.clientX / innerWidth, 1 - e.clientY / innerHeight]);
      },
      { signal, capture: true },
    );
    // A click on the page locks what the mouse found.
    window.addEventListener(
      'click',
      (e) => {
        if (!obj.mouse || isFromPanel(e)) return;
        entries.get(follow)?.commit(false);
        finish();
      },
      { signal, capture: true },
    );
  }

  // Follows the values, whatever changes them, and the controls that come and go.
  const watched: Watched = {
    row,
    isEditing: () => false,
    poll: () => state().some((v, i) => !Object.is(v, shown[i])),
    // Values change often; the menus only when an axis does.
    apply: () => (obj.x === shown[0] && obj.y === shown[2] ? place() : fill()),
    detached: 0,
  };
  watch(watched);
  const stop = watchRows(section.body, fill);
  signal.addEventListener('abort', () => {
    stop();
    observer.disconnect();
    unwatch(watched);
  });
  fill();
  return box;
}
