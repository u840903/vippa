import { createControl } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Container, Control, KeysOf } from '../core/types.js';

const CSS = `/*rg:number*/.rg-num{cursor:ew-resize;touch-action:pan-y;font-variant-numeric:tabular-nums}
.rg-num:focus,.rg-num.rg-short{cursor:text}
input.rg-short{flex:0 0 48px;padding:0 4px;border-color:transparent}
.rg-range{flex:1;appearance:none;height:14px;background:0 0;cursor:pointer}
.rg-range::-webkit-slider-runnable-track{height:2px;border-radius:1px;background:linear-gradient(var(--mu) 0 0) 0/var(--p,0%) 100% no-repeat,var(--l)}
.rg-range::-moz-range-track{height:2px;border-radius:1px;background:var(--l)}
.rg-range::-moz-range-progress{height:2px;border-radius:1px;background:var(--mu)}`;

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
export function decimalsOf(step: number): number {
  const s = String(step);
  const [mantissa = '', exp] = s.split('e');
  const dot = mantissa.indexOf('.');
  const mDecimals = dot < 0 ? 0 : mantissa.length - dot - 1;
  const d = exp === undefined ? mDecimals : mDecimals - Number(exp);
  return Math.min(10, Math.max(0, d));
}

/** `v.toFixed(d)` without trailing zeros. */
export function formatNumber(v: number, d: number): string {
  let s = v.toFixed(d);
  if (s.includes('.')) s = s.replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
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
          (big
            ? formatNumber(c / 10 ** big, big + d) + (big > 3 ? 'M' : 'k')
            : formatNumber(c, d)) + unit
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
        widget.append(r, box);
        const fromRange = (): number => clamp(snap(Number(r.value), step));
        r.addEventListener('input', () => commit(fromRange(), false), { signal });
        r.addEventListener('change', () => commit(fromRange(), true), { signal });
      } else {
        box.id = ctx.id;
        widget.append(box);
      }

      const typed = (): void => {
        let text = box.value.trim();
        if (text === fmt(current)) return;
        if (options.parse) {
          const v = text === '' ? null : options.parse(text);
          if (v === null || !Number.isFinite(v)) box.value = fmt(current);
          else commit(clamp(options.step !== undefined ? snap(v, step) : v), true);
          return;
        }
        if (unit && text.endsWith(unit)) text = text.slice(0, -unit.length).trim();
        let times = 1;
        const suffix = options.compact && /[km]$/i.exec(text)?.[0];
        if (suffix) {
          times = suffix === 'k' || suffix === 'K' ? 1e3 : 1e6;
          text = text.slice(0, -1);
        }
        const parsed = text === '' ? Number.NaN : Number(text) * times;
        if (!Number.isFinite(parsed)) {
          box.value = fmt(current);
          return;
        }
        const v = clamp(options.step !== undefined ? snap(parsed, step) : parsed);
        commit(v, true);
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
        range: hasRange ? ([min, max] as const) : undefined,
      };
    },
  );
}
