import { type Color, converter, inGamut, modeOkhsv, useMode } from 'culori/fn';
import { trimmed } from '../core/decimals.js';
import { round } from './format.js';

export interface PickerColor {
  l: number;
  c: number;
  h: number;
  alpha: number;
}

export interface PickerContext {
  root: ShadowRoot;
  signal: AbortSignal;
  hasAlpha: boolean;
  gamut: 'rgb' | 'p3' | null;
  onInput(c: PickerColor, final: boolean): void;
}

export interface Picker {
  /** Resets the OKLCH state. An undefined hue keeps the picker's own hue. */
  setColor(c: { l: number; c: number; h: number | undefined; alpha: number }): void;
  isDragging(): boolean;
}

type Rgb = { r: number; g: number; b: number };

const W = 240;
const H = 150;
/** The highest chroma any slider or the area offers. */
const MAX_C = 0.4;
/** How far the handle stays in from the area's edges: half its 14px width. */
const INSET = 7;
const CHANNELS = ['l', 'c', 'h', 'alpha'] as const;
const LABELS = ['lightness', 'chroma', 'hue', 'alpha'];
const MAXES = [1, MAX_C, 360, 1];

const clamp = (v: number, hi = 1): number => Math.min(hi, Math.max(0, v));
export const make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]>,
): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), props);

type Okhsv = { s?: number; v?: number };
type Oklch = { l?: number; c?: number };

/**
 * Builds the saturation/value area (OKHSV: a full square of sRGB colors at one hue, as in
 * most color pickers) and the OKLCH channel sliders inside `section`.
 */
export function createPicker(section: HTMLElement, ctx: PickerContext): Picker {
  useMode(modeOkhsv);
  const toHsv = converter('okhsv') as unknown as (c: Color) => Okhsv;
  const toLch = converter('oklch') as unknown as (c: Color) => Oklch;
  const { signal } = ctx;
  const state: PickerColor = { l: 0.5, c: 0, h: 0, alpha: 1 };
  let dragging = false;
  let drawnHue = Number.NaN;
  let frame = 0;
  let g2d: CanvasRenderingContext2D | null | undefined;
  let p3 = false;
  const on = <E extends Event>(el: HTMLElement, type: string, fn: (e: E) => void): void =>
    el.addEventListener(type, fn as EventListener, { signal });
  const emit = (final: boolean): void => ctx.onInput({ ...state }, final);

  const area = make('div', { className: 'rg-area' });
  const canvas = make('canvas', { width: W, height: H, tabIndex: 0 });
  canvas.setAttribute('aria-label', 'saturation and value');
  const handle = make('div', { className: 'rg-handle' });
  area.append(canvas, handle);
  section.append(area);

  const inputs = CHANNELS.slice(0, ctx.hasAlpha ? 4 : 3).map((channel, i) => {
    const input = make('input', {
      type: 'range',
      min: '0',
      max: String(MAXES[i]),
      step: i === 2 ? '0.1' : '0.001',
    });
    input.setAttribute('aria-label', LABELS[i] ?? channel);
    const slide = (final: boolean): void => {
      state[channel] = Number(input.value);
      sync(input);
      emit(final);
    };
    on(input, 'input', () => slide(false));
    on(input, 'change', () => slide(true));
    section.append(input);
    return input;
  });

  const wantP3 = typeof matchMedia === 'function' && matchMedia('(color-gamut: p3)').matches;
  // Colors the area and tracks can show: the control's gamut, or else the screen's.
  const shown = inGamut(ctx.gamut ?? (wantP3 ? 'p3' : 'rgb'));
  /** The highest chroma at `l` and `h` that `shown` holds, by bisection. */
  const maxC = (l: number, h: number): number => {
    let lo = 0;
    let hi = MAX_C;
    for (let n = 0; n < 12; n++) {
      const mid = (lo + hi) / 2;
      if (shown({ mode: 'oklch', l, c: mid, h })) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  const draw = (): void => {
    if (g2d === undefined) {
      g2d = canvas.getContext('2d', wantP3 ? { colorSpace: 'display-p3' } : undefined);
      p3 = g2d?.getContextAttributes?.().colorSpace === 'display-p3';
    }
    if (!g2d) return;
    drawnHue = state.h;
    const img = g2d.createImageData(W, H, p3 ? { colorSpace: 'display-p3' } : undefined);
    const data = img.data;
    const toDisplay = converter(p3 ? 'p3' : 'rgb') as unknown as (c: Color) => Rgb;
    const px = { mode: 'okhsv' as const, h: state.h, s: 0, v: 0 };
    // The same inset as the handle and the pointer, so the color under the pointer is the one
    // a click picks.
    const ix = INSET / (canvas.clientWidth || 236);
    const iy = INSET / (canvas.clientHeight || 120);
    let i = 0;
    for (let y = 0; y < H; y++) {
      px.v = 1 - clamp((y / (H - 1) - iy) / (1 - 2 * iy));
      for (let x = 0; x < W; x++) {
        px.s = clamp((x / (W - 1) - ix) / (1 - 2 * ix));
        const d = toDisplay(px as Color);
        data[i++] = clamp(d.r) * 255;
        data[i++] = clamp(d.g) * 255;
        data[i++] = clamp(d.b) * 255;
        data[i++] = 255;
      }
    }
    g2d.putImageData(img, 0, 0);
  };
  signal.addEventListener('abort', () => cancelAnimationFrame(frame));
  const o = (l: number, c: number, h: number, a = ''): string =>
    `oklch(${trimmed(l, 4)} ${trimmed(c, 4)} ${trimmed(h, 2)}${a})`;
  // Track stops stay inside the shown gamut, so browsers don't clip them into other hues.
  const at = (l: number, c: number, h: number, a?: string): string =>
    o(l, Math.min(c, maxC(l, h)), h, a);
  // Hue at a fixed, mid lightness, so the track reads even for very dark or pale colors. It
  // doesn't depend on the color, so it's built once.
  const hues = [0, 60, 120, 180, 240, 300, 360].map((d) => at(0.72, 0.17, d));

  const sync = (skip?: HTMLInputElement): void => {
    const { l, c, h } = state;
    const top = maxC(l, h);
    const current = o(l, Math.min(c, top), h);
    const tracks = [
      [0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => at(v, c, h)),
      [o(l, 0, h), o(l, top, h)],
      hues,
      [o(l, Math.min(c, top), h, ' / 0'), current],
    ];
    handle.style.setProperty('--rg-thumb', current);
    inputs.forEach((input, i) => {
      if (input !== skip) input.value = String(state[CHANNELS[i] ?? 'l']);
      // Each handle is filled with the color it points at; the hue handle with its track's.
      input.style.setProperty('--rg-thumb', i === 2 ? at(0.72, 0.17, h) : current);
      input.style.setProperty(
        '--rg-track',
        // Only hue blends in oklch: the other tracks reach gray, black or white, which have no
        // hue for oklch to keep, so it would invent one.
        `linear-gradient(in ${i === 2 ? 'oklch' : 'oklab'} to right, ${tracks[i]?.join(', ')})`,
      );
    });
    const hsv = toHsv({ mode: 'oklch', l, c, h } as Color);
    const inset = (f: number): string => `calc(${INSET}px + (100% - ${2 * INSET}px) * ${clamp(f)})`;
    handle.style.setProperty('left', inset(hsv.s ?? 0));
    handle.style.setProperty('top', inset(1 - (hsv.v ?? 0)));
    if (frame === 0 && !Object.is(h, drawnHue) && !signal.aborted) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!Object.is(state.h, drawnHue)) draw();
      });
    }
  };

  /** Sets lightness and chroma from a point in the area, as OKHSV saturation and value. */
  const pick = (s: number, v: number, final: boolean): void => {
    const lch = toLch({ mode: 'okhsv', h: state.h, s: clamp(s), v: clamp(v) } as Color);
    // Rounded, so a drag doesn't write float noise such as 0.30000000004.
    state.l = round(clamp(lch.l ?? 0), 4);
    state.c = round(lch.c ?? 0, 4);
    sync();
    emit(final);
  };
  const point = (e: PointerEvent, final: boolean): void => {
    const r = canvas.getBoundingClientRect();
    pick(
      (e.clientX - r.left - INSET) / (r.width - 2 * INSET),
      1 - (e.clientY - r.top - INSET) / (r.height - 2 * INSET),
      final,
    );
  };
  on<PointerEvent>(canvas, 'pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    canvas.focus();
    dragging = true;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointers cannot be captured.
    }
    point(e, false);
  });
  on<PointerEvent>(canvas, 'pointermove', (e) => {
    if (dragging) point(e, false);
  });
  const end = (e: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    if (e.type === 'pointerup') point(e, true);
    else emit(true);
  };
  on(canvas, 'pointerup', end);
  on(canvas, 'pointercancel', end);
  on<KeyboardEvent>(canvas, 'keydown', (e) => {
    const i = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].indexOf(e.key);
    if (i < 0) return;
    e.preventDefault();
    // The arrows move the handle: left and right change saturation, up and down value.
    const delta = (i % 2 ? 0.01 : -0.01) * (e.shiftKey ? 10 : 1);
    const hsv = toHsv({ mode: 'oklch', ...state } as Color);
    const s = hsv.s ?? 0;
    const v = hsv.v ?? 0;
    pick(i < 2 ? s + delta : s, i < 2 ? v : v + delta, true);
  });

  sync();
  return {
    setColor(c) {
      Object.assign(state, c, { h: c.h ?? state.h });
      sync();
    },
    isDragging: () => dragging,
  };
}
