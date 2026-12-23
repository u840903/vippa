import { type Color, colorsNamed, converter, getMode, parse } from 'culori/fn';
import { trimmed } from '../core/decimals.js';
import type { ColorValue, Format, Notation } from './types.js';

/** A culori color object, loosely typed so channels can be read by name. */
export type ColorObj = {
  mode: string;
  alpha?: number;
  [channel: string]: number | string | undefined;
};

const f = (notation: Notation, alpha = false, legacy = false, hexDigits?: number): Format =>
  ({ notation, alpha, legacy, hexDigits }) as Format;

/** Detects the notation of a color value, or returns null if it is not a supported form. */
export function detectFormat(value: unknown): Format | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 0 && value < 2 ** 24 ? f('number') : null;
  }
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return ['r', 'g', 'b'].every((k) => typeof o[k] === 'number') ? f('object', 'a' in o) : null;
  }
  if (typeof value !== 'string') return null;
  const m = /^(?:#([0-9a-f]+)|([a-z-]+)\(([^()]*)\)|([a-z]+))$/.exec(value.trim().toLowerCase());
  if (!m) return null;
  const [, hex, name = '', inner = '', word] = m;
  if (hex) {
    const n = hex.length;
    return n === 3 || n === 4 || n === 6 || n === 8 ? f('hex', n % 4 === 0, false, n) : null;
  }
  if (word) return word !== 'transparent' && Object.hasOwn(colorsNamed, word) ? f('named') : null;
  const legacy = inner.includes(',');
  const alpha = legacy ? inner.split(',').length === 4 : inner.includes('/');
  if (name === 'color') return /^\s*display-p3\s/.test(inner) ? f('p3', alpha) : null;
  return /^(rgb|hsl)a?$|^(hwb|lab|lch|oklab|oklch)$/.test(name)
    ? f(name.replace(/a$/, '') as Notation, alpha, legacy)
    : null;
}

/** Parses a value with a known format into a culori color; `none` channels become 0. */
export function parseValue(value: ColorValue, format: Format): ColorObj | undefined {
  if (format.notation === 'number') {
    const n = value as number;
    return {
      mode: 'rgb',
      r: ((n >> 16) & 255) / 255,
      g: ((n >> 8) & 255) / 255,
      b: (n & 255) / 255,
    };
  }
  if (format.notation === 'object') {
    const o = value as { r: number; g: number; b: number; a?: number };
    const res: ColorObj = { mode: 'lrgb', r: o.r, g: o.g, b: o.b };
    if (typeof o.a === 'number') res.alpha = o.a;
    return res;
  }
  const parsed = parse((value as string).trim().toLowerCase()) as ColorObj | undefined;
  if (!parsed) return undefined;
  const res: ColorObj = { ...parsed };
  for (const ch of getMode(res.mode as Color['mode']).channels) {
    if (ch !== 'h' && ch !== 'alpha' && res[ch] === undefined) res[ch] = 0;
  }
  return res;
}

const ch = (c: ColorObj, name: string): number => {
  const v = c[name];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
};

export const round = (n: number, d: number): number => Number(n.toFixed(d));
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

export function convert(color: ColorObj, mode: string): ColorObj {
  return converter(mode as Color['mode'])(color as unknown as Color) as unknown as ColorObj;
}

const inside = (c: ColorObj): boolean =>
  ['r', 'g', 'b'].every((k) => ch(c, k) >= -1e-5 && ch(c, k) <= 1 + 1e-5);

/**
 * Maps a color into the sRGB or P3 gamut, clamped to 0–1, keeping alpha. Out-of-gamut colors
 * use the CSS Color 4 algorithm that culori's `toGamut` implements: a binary search on OKLCH
 * chroma that stops once the clipped color is within a deltaE OK of 0.02 (see DECISIONS.md).
 */
function mapInto(color: ColorObj, dest: 'rgb' | 'p3'): ColorObj {
  const clip = (c: ColorObj): ColorObj => {
    const out: ColorObj = { mode: dest, r: 0, g: 0, b: 0 };
    for (const k of ['r', 'g', 'b']) out[k] = clamp01(ch(c, k));
    if (color.alpha !== undefined) out.alpha = color.alpha;
    return out;
  };
  let res = convert(color, dest);
  if (!inside(res)) {
    const lch = convert(color, 'oklch');
    const l = ch(lch, 'l');
    let lo = 0;
    let hi = l > 0 && l < 1 ? ch(lch, 'c') : 0;
    while (hi - lo > 1e-4) {
      const c = { ...lch, c: (lo + hi) / 2 };
      const r = convert(c, dest);
      const a = convert(c, 'oklab');
      const b = convert(clip(r), 'oklab');
      const de = Math.hypot(
        ch(a, 'l') - ch(b, 'l'),
        ch(a, 'a') - ch(b, 'a'),
        ch(a, 'b') - ch(b, 'b'),
      );
      if (inside(r) || de <= 0.02) lo = c.c;
      else hi = c.c;
    }
    res = convert({ ...lch, c: lo }, dest);
  }
  return clip(res);
}

const byte = (v: number): number => Math.round(clamp01(v) * 255);
const SRGB = ['hex', 'named', 'rgb', 'hsl', 'hwb', 'number', 'object'];

/** Serializes `color` in `format`. For objects, changes `target` in place and returns it. */
export function serialize(color: ColorObj, format: Format, target?: object): ColorValue {
  const { notation, alpha } = format;
  const a = trimmed(alpha ? clamp01(color.alpha ?? 1) : 1, 3);
  const gamut = notation === 'p3' ? 'p3' : SRGB.includes(notation) ? 'rgb' : '';
  const mapped = gamut ? mapInto(color, gamut) : color;
  const mode =
    notation === 'object'
      ? 'lrgb'
      : gamut === 'rgb' && notation !== 'hsl' && notation !== 'hwb'
        ? 'rgb'
        : notation;
  const c = convert(mapped, mode);
  const v = (k: string, d: number, scale = 1): string => trimmed(ch(c, k) * scale, d);
  const bytes = ['r', 'g', 'b'].map((k) => byte(ch(c, k)));
  if (notation === 'number')
    return ((bytes[0] ?? 0) << 16) + ((bytes[1] ?? 0) << 8) + (bytes[2] ?? 0);
  if (notation === 'object') {
    const out = (target ?? {}) as Record<string, number>;
    for (const k of ['r', 'g', 'b']) out[k] = round(ch(c, k), 4);
    if (alpha) out.a = Number(a);
    return out as ColorValue;
  }
  if (notation === 'hex' || notation === 'named') {
    if (alpha && notation === 'hex') bytes.push(byte(Number(a)));
    const pairs = bytes.map((n) => n.toString(16).padStart(2, '0'));
    const short = (format.hexDigits ?? 6) < 6 && pairs.every((p) => p[0] === p[1]);
    return `#${pairs.map((p) => (short ? p[0] : p)).join('')}`;
  }
  let parts: string[];
  if (notation === 'rgb') parts = ['r', 'g', 'b'].map((k) => v(k, 0, 255));
  else if (notation === 'hsl' || notation === 'hwb') {
    parts = [v('h', 1), ...[...notation.slice(1)].map((k) => `${v(k, 1, 100)}%`)];
  } else if (notation === 'p3') parts = ['display-p3', ...['r', 'g', 'b'].map((k) => v(k, 4))];
  else {
    const d = notation.startsWith('ok') ? 4 : 2;
    parts = [...notation.slice(-3)].map((k) => v(k, k === 'h' ? 2 : d));
  }
  const name = notation === 'p3' ? 'color' : notation;
  if (format.legacy) {
    return `${name}${alpha ? 'a' : ''}(${(alpha ? [...parts, a] : parts).join(', ')})`;
  }
  return `${name}(${parts.join(' ')}${alpha ? ` / ${a}` : ''})`;
}

/** CSS for showing `color` on screen, mapped to the display's gamut. */
export function toDisplayCss(color: ColorObj): string {
  const p3 = typeof matchMedia === 'function' && matchMedia('(color-gamut: p3)').matches;
  return serialize(color, { notation: p3 ? 'p3' : 'rgb', legacy: false, alpha: true }) as string;
}

/** A value as it appears in error messages. */
export function describeValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return `0x${value.toString(16).padStart(6, '0')}`;
  if (value !== null && typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
