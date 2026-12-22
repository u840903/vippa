import type { Follow, Modifier, Sound, Voice } from '../live/types.js';
import { type Analysis, analyse, RATE } from './analyse.js';
import type { AudioSource } from './types.js';

/** One audio device for every sound, so they share a clock. */
let device: AudioContext | null = null;
const context = (): AudioContext => {
  device ??= new AudioContext();
  return device;
};

interface Decoded {
  buffer: AudioBuffer;
  analysis: Analysis;
}
/** Decoded and analysed audio, by source (or by URL), so sounds on one file decode it once. */
const cache = new Map<unknown, Promise<Decoded>>();

const decode = (source: AudioSource): Promise<Decoded> => {
  const key = source.key ?? source;
  let p = cache.get(key);
  if (!p) {
    p = source.load(new OfflineAudioContext(2, 1, 44100)).then(({ buffer }) => ({
      buffer,
      analysis: analyse(buffer),
    }));
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
};

export interface SoundOptions {
  /** How the sound pushes controls. */
  modifiers?: Modifier[];
}

/**
 * A named sound for `live()`: audio from `source`, analysed once, and the modifiers that push
 * controls as it plays. Sounds on the same file (the same source, or the same URL) share its
 * audio, so "Drums soft" and "Drums hard" can differ only in their modifiers.
 */
export function sound(source: AudioSource, options: SoundOptions = {}): Sound {
  let loaded: Decoded | null = null;
  let loading: Promise<void> | null = null;
  const series = (f: Exclude<Follow, 'onset'>): Float32Array | undefined => loaded?.analysis[f];
  return {
    modifiers: options.modifiers ?? [],
    load() {
      // A failed load is forgotten, so the next load() tries again.
      loading ??= decode(source).then(
        (d) => {
          loaded = d;
        },
        (error: unknown) => {
          loading = null;
          throw error;
        },
      );
      return loading;
    },
    get duration() {
      return loaded?.buffer.duration ?? 0;
    },
    get onsets() {
      return loaded?.analysis.onsets ?? [];
    },
    signal(f, t) {
      const s = series(f);
      if (!s || t < 0) return 0;
      const x = t * RATE;
      const i = Math.floor(x);
      const last = s.length - 1;
      if (i >= last) return s[last] as number;
      const w = x - i;
      return (s[i] as number) * (1 - w) + (s[i + 1] as number) * w;
    },
    clock: () => (device?.state === 'running' ? device.currentTime : null),
    wake() {
      void context()
        .resume()
        .catch(() => undefined);
    },
    play(offset): Voice {
      const ctx = context();
      const node = ctx.createBufferSource();
      node.buffer = (loaded as Decoded).buffer;
      node.loop = true;
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0, now);
      node.connect(gain).connect(ctx.destination);
      node.start(now, Math.max(0, offset));
      let level = -1;
      return {
        gain(v) {
          if (Math.abs(v - level) < 0.001) return;
          if (level < 0) gain.gain.linearRampToValueAtTime(v, ctx.currentTime + 0.02);
          else gain.gain.setTargetAtTime(v, ctx.currentTime, 0.015);
          level = v;
        },
        stop(fade = 0.05) {
          const at = ctx.currentTime;
          gain.gain.cancelScheduledValues(at);
          gain.gain.setValueAtTime(gain.gain.value, at);
          gain.gain.linearRampToValueAtTime(0, at + fade);
          node.stop(at + fade + 0.01);
          node.onended = () => gain.disconnect();
        },
      };
    },
    mix(ctx, when, offset, length, curve, rate) {
      if (!loaded || length <= 0) return;
      const node = ctx.createBufferSource();
      node.buffer = loaded.buffer;
      node.loop = true;
      const gain = ctx.createGain();
      gain.gain.setValueCurveAtTime(curve, when, Math.max((curve.length - 1) / rate, 1 / rate));
      node.connect(gain).connect(ctx.destination);
      node.start(when, Math.max(0, offset));
      node.stop(when + length);
    },
  };
}
