import type { Features, Onset } from './types.js';

/** FFT size: at 44.1 kHz a bin is 43 Hz wide, enough to tell bass from mid. */
const N = 1024;
/** Analysis frames per second. */
const RATE = 86;
/** Bands, in Hz: bass, mid, treble. */
const BANDS: [number, number][] = [
  [20, 250],
  [250, 2000],
  [2000, 16000],
];
/** Attack and release of the smoothing, in seconds. */
const ATTACK = 0.01;
const RELEASE = 0.15;
/** dB below the loud end that count as silence, left out when finding the bottom of the range. */
const SILENCE = 50;
/** The least dB between 0 and 1. */
const MIN_SPAN = 12;
/** Onsets at least this far apart, in seconds. */
const GAP = 0.06;

export interface Analysis {
  level: Float32Array;
  bass: Float32Array;
  mid: Float32Array;
  treble: Float32Array;
  onsets: Onset[];
}

type Spectrum = Float32Array | Float64Array;

/** Each band's FFT bins, from and to (not included), at `sampleRate`. */
const bandBins = (sampleRate: number): [number, number][] =>
  BANDS.map(([lo, hi]) => [
    Math.max(1, Math.round((lo * N) / sampleRate)),
    Math.min(N / 2, Math.round((hi * N) / sampleRate)),
  ]);

/** A band's energy in dB, from a power spectrum and the band's bins. */
function bandDb(power: Spectrum, [a, b]: [number, number]): number {
  let energy = 0;
  for (let k = a; k < b; k++) energy += power[k] as number;
  return 10 * Math.log10(energy + 1e-10);
}

/**
 * Spectral flux: how much the compressed spectrum rose since `previous` (compressed). Compresses
 * `power` in place, so it can be the next `previous`.
 */
function flux(power: Spectrum, previous: Spectrum): number {
  let rise = 0;
  for (let k = 1; k < N / 2; k++) {
    const m = Math.log1p(10 * Math.sqrt(power[k] as number));
    rise += Math.max(0, m - (previous[k] as number));
    power[k] = m;
  }
  return rise;
}

/** An in-place radix-2 FFT of `re` and `im` (length N). */
function fft(re: Float64Array, im: Float64Array, cos: Float64Array, sin: Float64Array): void {
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const r = re[i] as number;
      re[i] = re[j] as number;
      re[j] = r;
      const m = im[i] as number;
      im[i] = im[j] as number;
      im[j] = m;
    }
  }
  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1;
    const step = N / size;
    for (let start = 0; start < N; start += size) {
      for (let k = 0; k < half; k++) {
        const a = start + k;
        const b = a + half;
        const c = cos[k * step] as number;
        const s = sin[k * step] as number;
        const br = re[b] as number;
        const bi = im[b] as number;
        const tr = br * c + bi * s;
        const ti = bi * c - br * s;
        re[b] = (re[a] as number) - tr;
        im[b] = (im[a] as number) - ti;
        re[a] = (re[a] as number) + tr;
        im[a] = (im[a] as number) + ti;
      }
    }
  }
}

/** The value at fraction `p` (0–1) of the sorted values. */
const percentile = (values: Float32Array, p: number): number => {
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
};

/**
 * Maps a series of decibels to 0–1 against the music's own range, then smooths it. The top is the
 * 98th percentile. The bottom is the 5th percentile of what is within `SILENCE` dB of the top, so
 * silence (an intro, a tail, a gap) doesn't squeeze the music into the top of the range; and it is
 * at least `MIN_SPAN` dB below the top, so a steady track reads as loud rather than as noise.
 */
function shape(series: Float32Array): Float32Array {
  const top = percentile(series, 0.98);
  const heard = series.filter((x) => x > top - SILENCE);
  const lo = Math.min(heard.length ? percentile(heard, 0.05) : top, top - MIN_SPAN);
  const span = top - lo;
  const up = Math.exp(-1 / (ATTACK * RATE));
  const down = Math.exp(-1 / (RELEASE * RATE));
  let y = 0;
  return series.map((x) => {
    const v = Math.min(1, Math.max(0, (x - lo) / span));
    y = v + (y - v) * (v > y ? up : down);
    return y;
  });
}

/**
 * Works out loudness, three bands and onsets across a whole track, `RATE` times a second. Each
 * series is mapped to 0–1 against the track's own range and smoothed.
 */
export function analyse(buffer: AudioBuffer): Analysis {
  const rate = buffer.sampleRate;
  const mono = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++)
      mono[i] = (mono[i] as number) + (data[i] as number) / buffer.numberOfChannels;
  }
  const hop = rate / RATE;
  const frames = Math.max(1, Math.ceil(buffer.length / hop));
  const series = [0, 1, 2, 3].map(() => new Float32Array(frames));
  const rises = new Float32Array(frames);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const cos = new Float64Array(N / 2);
  const sin = new Float64Array(N / 2);
  const hann = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    if (k < N / 2) {
      cos[k] = Math.cos((2 * Math.PI * k) / N);
      sin[k] = Math.sin((2 * Math.PI * k) / N);
    }
    hann[k] = 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / N);
  }
  const bins = bandBins(rate);
  let previous = new Float64Array(N / 2);
  let current = new Float64Array(N / 2);
  for (let f = 0; f < frames; f++) {
    const start = Math.round(f * hop) - N / 2;
    let sum = 0;
    for (let k = 0; k < N; k++) {
      const x = mono[start + k] ?? 0;
      sum += x * x;
      re[k] = x * (hann[k] as number);
      im[k] = 0;
    }
    fft(re, im, cos, sin);
    (series[0] as Float32Array)[f] = 10 * Math.log10(sum / N + 1e-10);
    for (let k = 0; k < N / 2; k++) current[k] = (re[k] as number) ** 2 + (im[k] as number) ** 2;
    for (let i = 0; i < bins.length; i++)
      (series[i + 1] as Float32Array)[f] = bandDb(current, bins[i] as [number, number]);
    // spectral flux: how much the (compressed) spectrum rose since the previous frame
    rises[f] = flux(current, previous);
    const swap = previous;
    previous = current;
    current = swap;
  }
  // onsets: peaks of the flux above a moving median, at least GAP apart
  const top = percentile(rises, 0.98) || 1;
  const onsets: Onset[] = [];
  const window: number[] = [];
  // From frame 0, against silence before it: a hit right at the start is an onset too.
  for (let f = 0; f < frames - 1; f++) {
    window.length = 0;
    for (let k = Math.max(0, f - 8); k <= Math.min(frames - 1, f + 8); k++)
      window.push(rises[k] as number);
    window.sort((a, b) => a - b);
    const x = rises[f] as number;
    const t = f / RATE;
    if (
      x > (window[window.length >> 1] as number) + 0.1 * top &&
      x > (rises[f - 1] ?? 0) &&
      x >= (rises[f + 1] as number) &&
      t - (onsets.at(-1)?.t ?? -1) >= GAP
    ) {
      onsets.push({ t, strength: Math.min(1, x / top) });
    }
  }
  const [level, bass, mid, treble] = series.map(shape) as [
    Float32Array,
    Float32Array,
    Float32Array,
    Float32Array,
  ];
  return { level, bass, mid, treble, onsets };
}

/** A series' value at `t` seconds (0 or later), between analysis frames. */
export function sampleAt(series: Float32Array, t: number): number {
  const x = t * RATE;
  const i = Math.floor(x);
  const last = series.length - 1;
  if (i >= last) return series[last] as number;
  const w = x - i;
  return (series[i] as number) * (1 - w) + (series[i + 1] as number) * w;
}

/** The features at `t` seconds. */
export function featuresAt(a: Analysis, t: number): Features {
  const at = (series: Float32Array): number => sampleAt(series, Math.max(0, t));
  return { level: at(a.level), bass: at(a.bass), mid: at(a.mid), treble: at(a.treble) };
}
