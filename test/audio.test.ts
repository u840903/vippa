import { describe, expect, test } from 'vitest';
import { type AudioSource, fileSource, loadAudio, sound } from '../src/audio.ts';

const RATE = 44100;

/** A mono buffer of `seconds`, filled sample by sample. */
function buffer(seconds: number, sample: (t: number) => number): AudioBuffer {
  const b = new OfflineAudioContext(1, 1, RATE).createBuffer(1, Math.round(seconds * RATE), RATE);
  const data = b.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = sample(i / RATE);
  return b;
}

/** A source that hands over a buffer as it is, with an optional state. */
const bufferSource = <S>(b: AudioBuffer, state?: (t: number) => S): AudioSource<S> => ({
  load: async () => ({ buffer: b, state, name: 'test' }),
});

/** A 16-bit mono WAV file of a buffer. */
function wav(b: AudioBuffer): ArrayBuffer {
  const data = b.getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + data.length * 2));
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  out.setUint32(4, 36 + data.length * 2, true);
  text(8, 'WAVEfmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, b.sampleRate, true);
  out.setUint32(28, b.sampleRate * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  text(36, 'data');
  out.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) {
    out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i] as number)) * 32767, true);
  }
  return out.buffer;
}

// 1 s of 100 Hz, then 1 s of 5 kHz, twice
const lowHigh = () =>
  buffer(4, (t) => 0.5 * Math.sin(2 * Math.PI * (Math.floor(t) % 2 ? 5000 : 100) * t));

// short noise bursts over silence; a fixed generator, so the test sees the same noise each time
const HITS = [0.5, 1, 1.5, 2.25];
function clicks(hits: number[] = HITS): AudioBuffer {
  let seed = 1;
  const noise = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 2 ** 32) * 2 - 1;
  };
  return buffer(3, (t) => {
    const since = Math.min(...hits.map((h) => (t >= h ? t - h : 9)));
    return since < 0.03 ? noise() * Math.exp(-since * 100) : 0;
  });
}

describe('loadAudio and the analysis', () => {
  test('bass and treble follow where the energy is', async () => {
    const track = await loadAudio(bufferSource(lowHigh()));
    expect(track.duration).toBeCloseTo(4, 3);
    for (const t of [0.5, 2.5]) {
      expect(track.at(t).bass).toBeGreaterThan(0.8);
      expect(track.at(t).treble).toBeLessThan(0.2);
    }
    for (const t of [1.5, 3.5]) {
      expect(track.at(t).treble).toBeGreaterThan(0.8);
      expect(track.at(t).bass).toBeLessThan(0.2);
    }
  });

  test('level goes from 0 in silence to 1 when loud, smoothed in between', async () => {
    const track = await loadAudio(
      bufferSource(buffer(2, (t) => (t < 1 ? 0 : 0.8 * Math.sin(2 * Math.PI * 440 * t)))),
    );
    expect(track.at(0.5).level).toBeLessThan(0.05);
    expect(track.at(1.5).level).toBeGreaterThan(0.95);
    // the release is slower than the attack
    const fall = await loadAudio(
      bufferSource(buffer(2, (t) => (t < 1 ? 0.8 * Math.sin(2 * Math.PI * 440 * t) : 0))),
    );
    expect(fall.at(1.05).level).toBeGreaterThan(0.3);
    expect(track.at(1.05).level).toBeGreaterThan(0.9);
  });

  test('a long silence does not squeeze the music into the top of the range', async () => {
    // 2 s of a tone that swells by 9 dB each second, then 3 s of silence
    const tone = (t: number) =>
      t < 2 ? (Math.floor(t * 2) % 2 ? 0.6 : 0.21) * Math.sin(2 * Math.PI * 440 * t) : 0;
    const track = await loadAudio(bufferSource(buffer(5, tone)));
    const quiet = track.at(0.4).level;
    const loud = track.at(0.9).level;
    expect(loud).toBeGreaterThan(0.95);
    expect(quiet).toBeLessThan(0.5);
    expect(quiet).toBeGreaterThan(0.1);
    expect(track.at(4).level).toBeLessThan(0.05);
  });

  test('onsets land on the hits, once each', async () => {
    const track = await loadAudio(bufferSource(clicks()));
    expect(track.onsets.length).toBe(HITS.length);
    track.onsets.forEach((o, i) => {
      expect(Math.abs(o.t - (HITS[i] as number))).toBeLessThan(0.025);
      expect(o.strength).toBeGreaterThan(0);
      expect(o.strength).toBeLessThanOrEqual(1);
    });
  });

  test('a source state passes through, and is undefined without one', async () => {
    const withState = await loadAudio(bufferSource(lowHigh(), (t) => ({ twice: t * 2 })));
    expect(withState.state(1.5)).toEqual({ twice: 3 });
    expect((await loadAudio(bufferSource(lowHigh()))).state(1)).toBeUndefined();
  });

  test('fileSource decodes a WAV from an ArrayBuffer, a Blob and a URL, and names it', async () => {
    const bytes = wav(lowHigh());
    const a = await loadAudio(fileSource(bytes, 'mine'));
    expect(a.duration).toBeCloseTo(4, 2);
    expect(a.name).toBe('mine');
    expect(bytes.byteLength).toBeGreaterThan(0); // not detached
    const b = await loadAudio(fileSource(new File([bytes], 'tune.wav')));
    expect(b.name).toBe('tune.wav');
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
    const c = await loadAudio(fileSource(url));
    URL.revokeObjectURL(url);
    expect(c.duration).toBeCloseTo(4, 2);
    expect(c.at(0.5).bass).toBeCloseTo(a.at(0.5).bass, 3);
  });
});

describe('sound()', () => {
  test('loads once, and reads its analysis at any time', async () => {
    let loads = 0;
    const b = lowHigh();
    const src: AudioSource = {
      load: async () => {
        loads++;
        return { buffer: b };
      },
    };
    const s = sound(src, { modifiers: [{ target: 'x', follows: 'bass', mode: 'add', amount: 1 }] });
    expect(s.duration).toBe(0);
    expect(s.signal('bass', 0.5)).toBe(0);
    await Promise.all([s.load(), s.load()]);
    expect(loads).toBe(1);
    expect(s.duration).toBeCloseTo(4, 3);
    expect(s.signal('bass', 0.5)).toBeGreaterThan(0.8);
    expect(s.signal('treble', 1.5)).toBeGreaterThan(0.8);
    expect(s.modifiers).toHaveLength(1);
  });

  test('two sounds on one source, or one URL, decode it once', async () => {
    let loads = 0;
    const b = lowHigh();
    const src: AudioSource = {
      load: async () => {
        loads++;
        return { buffer: b };
      },
    };
    await Promise.all([sound(src).load(), sound(src).load()]);
    expect(loads).toBe(1);
    const url = URL.createObjectURL(new Blob([wav(lowHigh())], { type: 'audio/wav' }));
    const one = sound(fileSource(url));
    const two = sound(fileSource(url));
    await Promise.all([one.load(), two.load()]);
    URL.revokeObjectURL(url);
    expect(two.signal('bass', 0.5)).toBe(one.signal('bass', 0.5));
  });

  test('onsets come from the analysis', async () => {
    const s = sound({ load: async () => ({ buffer: clicks() }) });
    await s.load();
    expect(s.onsets).toHaveLength(HITS.length);
    s.onsets.forEach((o, i) => {
      expect(Math.abs(o.t - (HITS[i] as number))).toBeLessThan(0.025);
    });
  });

  test('mix() renders it into an offline context, with its gain', async () => {
    const tone = buffer(1, (t) => 0.5 * Math.sin(2 * Math.PI * 440 * t));
    const s = sound({ load: async () => ({ buffer: tone }) });
    await s.load();
    const ctx = new OfflineAudioContext(1, RATE * 2, RATE);
    // silent for the first half second, then full
    s.mix(ctx, 0.5, 0, 1.5, new Float32Array([1, 1]), 1);
    const out = (await ctx.startRendering()).getChannelData(0);
    const peak = (a: number, b: number) =>
      Math.max(...Array.from(out.subarray(a * RATE, b * RATE), Math.abs));
    expect(peak(0, 0.45)).toBe(0);
    expect(peak(0.6, 1.4)).toBeGreaterThan(0.4);
    // it loops past its own second
    expect(peak(1.6, 1.95)).toBeGreaterThan(0.4);
  });

  test('play() starts a voice that can be turned down and stopped', async () => {
    const s = sound({ load: async () => ({ buffer: lowHigh() }) });
    await s.load();
    s.wake?.();
    const v = s.play(1);
    v.gain(0.5);
    v.stop(0.01);
    expect(s.clock() === null || typeof s.clock() === 'number').toBe(true);
  });
});

describe('review fixes', () => {
  test('a hit right at the start is an onset', async () => {
    const hits = [0, 1, 2];
    const track = await loadAudio(bufferSource(clicks(hits)));
    expect(track.onsets.map((o) => Math.round(o.t))).toEqual(hits);
  });

  test('a picked file named with % or # keeps its name', async () => {
    const bytes = wav(lowHigh());
    expect((await loadAudio(fileSource(new File([bytes], '50% mix #2.wav')))).name).toBe(
      '50% mix #2.wav',
    );
  });

  test('a sound that failed to load loads on the next try', async () => {
    let tries = 0;
    const s = sound({
      load: async () => {
        if (tries++ === 0) throw new Error('offline');
        return { buffer: lowHigh() };
      },
    });
    await expect(s.load()).rejects.toThrow('offline');
    await s.load();
    expect(s.duration).toBeGreaterThan(0);
  });
});
