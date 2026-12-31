import { createControl } from '../core/control.js';
import { trimmed } from '../core/decimals.js';
import { adopt } from '../core/styles.js';
import type { Container, Control, KeysOf } from '../core/types.js';

// On a touch screen a slider has a line of its own, under its label and box, and is dragged from
// anywhere along it: the range itself takes no touches (a finger would have to hit its handle).
// In a narrow window, where the panel covers the piece, all of it is gone during the drag.
const CSS = `/*rg:number*/.rg-num{cursor:ew-resize;touch-action:pan-y;font-variant-numeric:tabular-nums}
.rg-num:focus,.rg-num.rg-short{cursor:text}
input.rg-short{flex:0 0 48px;padding:0 4px;border-color:transparent}
.rg-track{flex:1;display:flex;min-width:0}
.rg-range{flex:1;appearance:none;height:14px;background:0 0;cursor:pointer}
.rg-range::-webkit-slider-runnable-track{height:2px;border-radius:1px;background:linear-gradient(var(--mu) 0 0) 0/var(--p,0%) 100% no-repeat,var(--l)}
.rg-range::-moz-range-track{height:2px;border-radius:1px;background:var(--l)}
.rg-range::-moz-range-progress{height:2px;border-radius:1px;background:var(--mu)}
@media (pointer:coarse){.rg-row:has(>.rg-widget>.rg-track){flex-wrap:wrap;row-gap:0}
.rg-row:has(>.rg-widget>.rg-track)>label{flex:1}
.rg-widget:has(>.rg-track){display:contents}
.rg-track{order:1;flex:0 0 100%;touch-action:pan-y;cursor:pointer}
.rg-widget input.rg-short{flex:0 0 72px;text-align:right}
.rg-panel .rg-range{height:26px;pointer-events:none}}
@media (max-width:600px){.rg-fixed.rg-hold{opacity:0}}`;

export interface NumberOptions {
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  /** Text shown after the value in the box, such as `'px'` or `'%'`. Typing it is optional. */
  unit?: string;
  /**
   * Shows thousands and millions as `49k` and `1.2M`, and reads `30000`, `30k` and `0.03M` alike.
   * The bound value stays the full number.
   */
  compact?: boolean;
  /**
   * The box's text for a value, such as `21:37` for 21.61 hours. The slider and the bound value
   * stay numeric. Replaces `unit` and `compact`.
   */
  format?: (value: number) => string;
  /** Reads typed text back into a value, or `null` if it isn't one. Pairs with `format`. */
  parse?: (text: string) => number | null;
}

/** Number of decimals in `String(step)`, with exponent form expanded, capped at 10. */
function decimalsOf(step: number): number {
  const s = String(step);
  const [mantissa = '', exp] = s.split('e');
  const dot = mantissa.indexOf('.');
  const mDecimals = dot < 0 ? 0 : mantissa.length - dot - 1;
  const d = exp === undefined ? mDecimals : mDecimals - Number(exp);
  return Math.min(10, Math.max(0, d));
}

/** A numeric control: a slider and box when both bounds are given, otherwise a draggable box. */
export function number<T extends object, K extends KeysOf<T, number>>(
  parent: Container,
  obj: T,
  key: K,
  options: NumberOptions = {},
): Control<number> {
  return createControl<number>(
    parent,
    obj,
    key,
    'number',
    options.label ?? String(key),
    (widget, ctx) => {
      adopt(ctx.root, 'number', CSS);
      const { min, max } = options;
      const { signal } = ctx;
      const hasRange = min !== undefined && max !== undefined;
      const step =
        options.step ??
        (min !== undefined && max !== undefined
          ? (max - min) / 100
          : Number.isInteger(ctx.initial)
            ? 1
            : 0.01);
      const d = decimalsOf(step);
      const base = min ?? 0;
      const precision = Math.min(20, Math.max(d, decimalsOf(base)) + 2);
      const clamp = (v: number): number => {
        if (min !== undefined && v < min) return min;
        if (max !== undefined && v > max) return max;
        return v;
      };
      const snap = (v: number, s: number): number =>
        Number((base + Math.round((v - base) / s) * s).toFixed(precision));
      const unit = options.unit ?? '';
      const fmt = (v: number): string => {
        const c = clamp(v);
        if (options.format) return options.format(c);
        const big = options.compact && Math.abs(c) >= 1e3 ? (Math.abs(c) >= 1e6 ? 6 : 3) : 0;
        return (
          // As many decimals as the value has, so what's shown is exact and can be typed back.
          (big ? trimmed(c / 10 ** big, big + d) + (big > 3 ? 'M' : 'k') : trimmed(c, d)) + unit
        );
      };

      const box = document.createElement('input');
      box.type = 'text';
      box.inputMode = options.parse ? 'text' : 'decimal';
      box.className = 'rg-num';
      box.spellcheck = false;
      let range: HTMLInputElement | null = null;
      let current = ctx.initial;
      let dragging = false;

      const show = (v: number): void => {
        current = v;
        box.value = fmt(v);
        if (range) {
          const c = clamp(v);
          const lo = min as number;
          range.value = String(c);
          range.style.setProperty('--p', `${((c - lo) / ((max as number) - lo || 1)) * 100}%`);
        }
      };
      const commit = (v: number, final: boolean): void => {
        show(v);
        ctx.commit(v, final);
      };

      if (hasRange) {
        const r = document.createElement('input');
        range = r;
        r.type = 'range';
        r.className = 'rg-range';
        r.min = String(min);
        r.max = String(max);
        r.step = String(step);
        box.id = `${ctx.id}-box`;
        r.id = ctx.id;
        box.classList.add('rg-short');
        box.setAttribute('aria-label', options.label ?? String(key));
        const track = document.createElement('span');
        track.className = 'rg-track';
        track.append(r);
        widget.append(track, box);
        const fromRange = (): number => clamp(snap(Number(r.value), step));
        r.addEventListener('input', () => commit(fromRange(), false), { signal });
        r.addEventListener('change', () => commit(fromRange(), true), { signal });
        // Only a drag reaches the track itself, on a touch screen; one up or down scrolls the panel.
        let from: { id: number; x: number; y: number; value: number } | null = null;
        const hold = (on: boolean): void => {
          track.closest('.rg-panel')?.classList.toggle('rg-hold', on);
        };
        const release = (e: PointerEvent): void => {
          if (e.pointerId !== from?.id) return;
          from = null;
          if (!dragging) return;
          dragging = false;
          hold(false);
          commit(current, true);
        };
        track.addEventListener(
          'pointerdown',
          (e) => {
            if (e.target !== track || r.disabled || from) return;
            from = { id: e.pointerId, x: e.clientX, y: e.clientY, value: clamp(current) };
          },
          { signal },
        );
        track.addEventListener(
          'pointermove',
          (e) => {
            if (e.pointerId !== from?.id) return;
            const dx = e.clientX - from.x;
            const across = Math.abs(dx);
            if (!dragging && (across < 4 || across < Math.abs(e.clientY - from.y))) return;
            if (!dragging) hold(true);
            dragging = true;
            const share = dx / track.getBoundingClientRect().width;
            const v = clamp(snap(from.value + share * (max - min), step));
            if (!Object.is(v, current)) commit(v, false);
          },
          { signal },
        );
        // Once dragged, the finger is the slider's until it lifts: without this the browser may still
        // take it to scroll with when it strays up or down, and cancel the drag.
        track.addEventListener(
          'touchmove',
          (e) => {
            if (dragging && e.cancelable) e.preventDefault();
          },
          { signal, passive: false },
        );
        track.addEventListener('pointerup', release, { signal });
        track.addEventListener('pointercancel', release, { signal });
      } else {
        box.id = ctx.id;
        widget.append(box);
      }

      /** Reads the box's text as a number: null or NaN when it isn't one. */
      const read = (text: string): number | null => {
        if (options.parse) return text ? options.parse(text) : null;
        let digits = unit && text.endsWith(unit) ? text.slice(0, -unit.length).trim() : text;
        let times = 1;
        const suffix = options.compact && /[km]$/i.exec(digits)?.[0];
        if (suffix) {
          times = suffix.toLowerCase() === 'k' ? 1e3 : 1e6;
          digits = digits.slice(0, -1);
        }
        return digits ? Number(digits) * times : null;
      };
      const typed = (): void => {
        const text = box.value.trim();
        if (text === fmt(current)) return;
        const v = read(text);
        if (v === null || !Number.isFinite(v)) box.value = fmt(current);
        else commit(clamp(options.step !== undefined ? snap(v, step) : v), true);
      };

      box.addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'Enter') {
            typed();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const dir = e.key === 'ArrowUp' ? 1 : -1;
            commit(clamp(snap(current + dir * step * (e.shiftKey ? 10 : 1), step)), true);
          }
        },
        { signal },
      );
      box.addEventListener('blur', typed, { signal });

      if (!hasRange) {
        let pointer = -1;
        let startX = 0;
        let startValue = 0;
        box.addEventListener(
          'pointerdown',
          (e) => {
            if (e.button !== 0 || box.disabled || ctx.root.activeElement === box) return;
            e.preventDefault();
            pointer = e.pointerId;
            startX = e.clientX;
            startValue = current;
            dragging = false;
            try {
              box.setPointerCapture(e.pointerId);
            } catch {
              // Synthetic or already released pointers cannot be captured.
            }
          },
          { signal },
        );
        box.addEventListener(
          'mousedown',
          (e) => {
            if (pointer !== -1) e.preventDefault();
          },
          { signal },
        );
        box.addEventListener(
          'pointermove',
          (e) => {
            if (e.pointerId !== pointer) return;
            const dx = e.clientX - startX;
            if (!dragging && Math.abs(dx) > 3) dragging = true;
            if (!dragging) return;
            e.preventDefault();
            const mult = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
            const v = clamp(
              snap(startValue + Math.trunc(dx / 2) * step * mult, step * Math.min(1, mult)),
            );
            if (!Object.is(v, current)) commit(v, false);
          },
          { signal },
        );
        const end = (e: PointerEvent): void => {
          if (e.pointerId !== pointer) return;
          pointer = -1;
          if (dragging) {
            dragging = false;
            commit(current, true);
          } else if (e.type === 'pointerup') {
            box.focus();
            box.select();
          }
        };
        box.addEventListener('pointerup', end, { signal });
        box.addEventListener('pointercancel', end, { signal });
      }

      return {
        update: show,
        disable(flag) {
          box.disabled = flag;
          if (range) range.disabled = flag;
        },
        isEditing: () => dragging || ctx.root.activeElement === box,
        accepts: (value) => Number.isFinite(value) && clamp(value as number) === value,
        ...(hasRange && {
          range: [min, max] as const,
          at: (share: number) => clamp(snap(min + share * (max - min), step)),
          text: fmt,
        }),
      };
    },
  );
}
